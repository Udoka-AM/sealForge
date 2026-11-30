//! Auction CRUD and organiser-driven lifecycle transitions.

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use sealforge_api::types::{
    AuctionStatus, AuctionView, CreateAuction, CreatedAuction, Network, TrusteeInvite,
    UpdateAuction,
};
use serde::Deserialize;
use serde_json::json;
use uuid::Uuid;

use crate::{
    auth::{organiser_id, Signed},
    codes,
    db::{self, AuctionRow},
    error::ApiError,
    lifecycle::{can_transition, is_editable, is_public, Actor},
    validate::{self, min_window_blocks},
    AppState,
};

/// Load an auction owned by the signing organiser. Other organisers get 404,
/// so auction codes can't be probed.
async fn owned_auction(
    state: &AppState,
    req: &Signed,
    code: &str,
) -> Result<(Uuid, AuctionRow), ApiError> {
    let organiser = organiser_id(&state.db, &req.pubkey).await?;
    let row = db::auction_by_code(&state.db, code)
        .await?
        .filter(|a| a.organiser_id == organiser)
        .ok_or(ApiError::NotFound)?;
    Ok((organiser, row))
}

fn invalid_transition(from: AuctionStatus, to: AuctionStatus) -> ApiError {
    ApiError::conflict(
        "invalid_transition",
        format!("cannot move an auction from {from:?} to {to:?}").to_lowercase(),
    )
}

/// Move `row` to `to`, guarding against concurrent changes.
async fn transition(
    state: &AppState,
    row: &AuctionRow,
    to: AuctionStatus,
    actor: Actor,
    actor_id: Uuid,
    open_height: Option<u32>,
) -> Result<(), ApiError> {
    if !can_transition(row.status, to, actor) {
        return Err(invalid_transition(row.status, to));
    }
    let mut tx = state.db.begin().await?;
    let updated = sqlx::query(
        "UPDATE auctions SET status = $1, open_height = COALESCE($2, open_height), updated_at = now() \
         WHERE id = $3 AND status = $4",
    )
    .bind(to)
    .bind(open_height.map(|h| h as i32))
    .bind(row.id)
    .bind(row.status)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if updated == 0 {
        return Err(ApiError::conflict(
            "status_changed",
            "the auction changed; reload and retry",
        ));
    }
    db::audit(
        &mut *tx,
        Some(row.id),
        "organiser",
        Some(actor_id),
        "auction.transition",
        json!({ "from": row.status, "to": to }),
    )
    .await?;
    tx.commit().await?;
    Ok(())
}

/// `POST /v1/auctions`: create a draft with three trustee slots.
pub async fn create(
    State(state): State<AppState>,
    req: Signed,
) -> Result<(StatusCode, Json<CreatedAuction>), ApiError> {
    let organiser = organiser_id(&state.db, &req.pubkey).await?;
    let input: CreateAuction = req.json()?;
    // An escrow on another network would never be scanned, so bids sent to
    // it would wait for a manual sweep. Refuse it outright.
    if let Some(network) = state.settings.network {
        if input.network != network {
            return Err(ApiError::Validation(format!(
                "this coordinator runs on {}; it can't run a {} auction",
                validate::network_name(network),
                validate::network_name(input.network)
            )));
        }
    }
    validate::create_auction(&input)?;
    // The operator's fee, fixed for this auction from now on (issue #74).
    let (fee_bps, fee_ua) = match (state.settings.fee_bps, state.settings.fee_ua.as_deref()) {
        (0, _) | (_, None) => (0i16, None),
        (bps, Some(ua)) => {
            validate::shielded_ua(ua, input.network).map_err(|_| {
                ApiError::Internal(anyhow::anyhow!(
                    "SF_FEE_UA isn't a shielded address on {:?}",
                    input.network
                ))
            })?;
            (bps as i16, Some(ua.to_owned()))
        }
    };

    let mut tx = state.db.begin().await?;
    // Retry on the (astronomically unlikely) code collision.
    let mut created = None;
    for _ in 0..5 {
        let code = codes::auction_code();
        let id: Option<Uuid> = sqlx::query_scalar(
            "INSERT INTO auctions (code, organiser_id, title, description, lot_image_url, network, mode, bid_mode, \
             quantity, reserve_zat, close_height, payout_ua, reveal_close_height, fee_bps, fee_ua) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) \
             ON CONFLICT (code) DO NOTHING RETURNING id",
        )
        .bind(&code)
        .bind(organiser)
        .bind(input.title.trim())
        .bind(&input.description)
        .bind(&input.lot_image_url)
        .bind(input.network)
        .bind(input.mode)
        .bind(input.bid_mode)
        .bind(input.quantity as i32)
        .bind(input.reserve_zat as i64)
        .bind(input.close_height as i32)
        .bind(&input.payout_ua)
        .bind(input.reveal_close_height.map(|h| h as i32))
        .bind(fee_bps)
        .bind(&fee_ua)
        .fetch_optional(&mut *tx)
        .await?;
        if let Some(id) = id {
            created = Some((id, code));
            break;
        }
    }
    let (id, code) = created
        .ok_or_else(|| ApiError::Internal(anyhow::anyhow!("could not allocate an auction code")))?;

    let mut invites = Vec::with_capacity(input.trustees.len());
    for trustee in &input.trustees {
        let invite = codes::invite_code();
        sqlx::query("INSERT INTO trustees (auction_id, slot, label, invite_code_hash) VALUES ($1, $2, $3, $4)")
            .bind(id)
            .bind(trustee.slot as i16)
            .bind(trustee.label.trim())
            .bind(codes::sha256(&invite))
            .execute(&mut *tx)
            .await?;
        invites.push(TrusteeInvite {
            slot: trustee.slot,
            label: trustee.label.trim().to_owned(),
            invite_code: invite,
        });
    }
    db::audit(
        &mut *tx,
        Some(id),
        "organiser",
        Some(organiser),
        "auction.created",
        json!({ "code": code }),
    )
    .await?;
    tx.commit().await?;

    let row = db::auction_by_code(&state.db, &code)
        .await?
        .ok_or(ApiError::NotFound)?;
    Ok((
        StatusCode::CREATED,
        Json(CreatedAuction {
            auction: db::auction_view(&state.db, &row, true).await?,
            trustee_invites: invites,
        }),
    ))
}

#[derive(Debug, Deserialize)]
pub struct ListQuery {
    status: Option<AuctionStatus>,
}

/// `GET /v1/auctions?status=open`: public auctions only.
pub async fn list_public(
    State(state): State<AppState>,
    Query(query): Query<ListQuery>,
) -> Result<Json<Vec<AuctionView>>, ApiError> {
    let statuses: Vec<AuctionStatus> = match query.status {
        Some(s) if is_public(s) => vec![s],
        Some(_) => return Ok(Json(vec![])),
        None => [
            AuctionStatus::Open,
            AuctionStatus::Closed,
            AuctionStatus::Published,
            AuctionStatus::Refunding,
            AuctionStatus::Settled,
        ]
        .to_vec(),
    };
    let mut views = Vec::new();
    for row in db::auctions_where_status(&state.db, &statuses).await? {
        views.push(db::auction_view(&state.db, &row, false).await?);
    }
    Ok(Json(views))
}

/// `GET /v1/auctions/{code}`: public view. Drafts and cancelled auctions are hidden.
pub async fn get_public(
    State(state): State<AppState>,
    Path(code): Path<String>,
) -> Result<Json<AuctionView>, ApiError> {
    let row = db::auction_by_code(&state.db, &code)
        .await?
        .filter(|a| is_public(a.status))
        .ok_or(ApiError::NotFound)?;
    Ok(Json(db::auction_view(&state.db, &row, false).await?))
}

/// `GET /v1/console/auctions`: the signing organiser's auctions.
pub async fn list_own(
    State(state): State<AppState>,
    req: Signed,
) -> Result<Json<Vec<AuctionView>>, ApiError> {
    let organiser = organiser_id(&state.db, &req.pubkey).await?;
    let mut views = Vec::new();
    for row in db::auctions_for_organiser(&state.db, organiser).await? {
        views.push(db::auction_view(&state.db, &row, true).await?);
    }
    Ok(Json(views))
}

/// `GET /v1/console/auctions/{code}`
pub async fn get_own(
    State(state): State<AppState>,
    Path(code): Path<String>,
    req: Signed,
) -> Result<Json<AuctionView>, ApiError> {
    let (_, row) = owned_auction(&state, &req, &code).await?;
    Ok(Json(db::auction_view(&state.db, &row, true).await?))
}

/// `PATCH /v1/auctions/{code}`: edit before opening.
pub async fn update(
    State(state): State<AppState>,
    Path(code): Path<String>,
    req: Signed,
) -> Result<Json<AuctionView>, ApiError> {
    let (organiser, row) = owned_auction(&state, &req, &code).await?;
    if !is_editable(row.status) {
        return Err(ApiError::conflict(
            "not_editable",
            "auctions can only be edited before they open",
        ));
    }
    let input: UpdateAuction = req.json()?;
    validate::update_auction(&input, row.network)?;

    let mut tx = state.db.begin().await?;
    let updated = sqlx::query(
        "UPDATE auctions SET \
           title = COALESCE($1, title), description = COALESCE($2, description), \
           lot_image_url = COALESCE($3, lot_image_url), quantity = COALESCE($4, quantity), \
           reserve_zat = COALESCE($5, reserve_zat), close_height = COALESCE($6, close_height), \
           payout_ua = COALESCE($7, payout_ua), updated_at = now() \
         WHERE id = $8 AND status = $9",
    )
    .bind(input.title.as_deref().map(str::trim))
    .bind(&input.description)
    .bind(&input.lot_image_url)
    .bind(input.quantity.map(|q| q as i32))
    .bind(input.reserve_zat.map(|r| r as i64))
    .bind(input.close_height.map(|h| h as i32))
    .bind(&input.payout_ua)
    .bind(row.id)
    .bind(row.status)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if updated == 0 {
        return Err(ApiError::conflict(
            "status_changed",
            "the auction changed; reload and retry",
        ));
    }
    db::audit(
        &mut *tx,
        Some(row.id),
        "organiser",
        Some(organiser),
        "auction.updated",
        json!({}),
    )
    .await?;
    tx.commit().await?;

    let row = db::auction_by_code(&state.db, &code)
        .await?
        .ok_or(ApiError::NotFound)?;
    Ok(Json(db::auction_view(&state.db, &row, true).await?))
}

/// `POST /v1/auctions/{code}/open`
pub async fn open(
    State(state): State<AppState>,
    Path(code): Path<String>,
    req: Signed,
) -> Result<Json<AuctionView>, ApiError> {
    let (organiser, row) = owned_auction(&state, &req, &code).await?;
    if !can_transition(row.status, AuctionStatus::Open, Actor::Organiser) {
        return Err(invalid_transition(row.status, AuctionStatus::Open));
    }
    if row.escrow_ua.is_none() {
        return Err(ApiError::conflict(
            "dkg_incomplete",
            "the trustees have not finished key generation",
        ));
    }
    // Every trustee must have rebuilt the escrow address from its own group key
    // and signed for it; otherwise bids could go to an address the trustees
    // don't control.
    let unverified: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM trustees WHERE auction_id = $1 AND escrow_verified_at IS NULL",
    )
    .bind(row.id)
    .fetch_one(&state.db)
    .await?;
    if unverified > 0 {
        return Err(ApiError::conflict(
            "escrow_unverified",
            "every trustee must verify the escrow address before the auction opens",
        ));
    }
    // On mainnet every trustee must be vouched for by a long-term key (#67),
    // so a bidder can tell three independent trustees from one party holding
    // every seat. Bidders' browsers and the auditor refuse the escrow otherwise.
    if row.network == Network::Mainnet {
        let uncertified: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM trustees WHERE auction_id = $1 AND identity_cert IS NULL",
        )
        .bind(row.id)
        .fetch_one(&state.db)
        .await?;
        if uncertified > 0 {
            return Err(ApiError::conflict(
                "trustees_uncertified",
                "on mainnet every trustee must certify a long-term key before the auction opens",
            ));
        }
    }
    // Refunds reserve nothing for network fees: they come from the winners'
    // payments and the organiser's fee buffer. An auction may end with no
    // winners, so it opens only once the buffer is on chain (F19).
    let min_buffer = state.settings.min_fee_buffer_zat;
    if (row.fee_buffer_zat.max(0) as u64) < min_buffer {
        return Err(ApiError::conflict(
            "fee_buffer_required",
            format!(
                "send a fee buffer of at least {} zat to the escrow with memo SF1FEE:{} \
                 (`sealforge auction fund-fees {}`) before opening; {} zat has arrived. It pays \
                 the refunds' network fees if nobody wins, and what's unused returns with the payout",
                min_buffer, row.code, row.code, row.fee_buffer_zat
            ),
        ));
    }
    let tip = state
        .chain_tip()
        .ok_or_else(|| ApiError::Unavailable("chain height unknown; is the node synced?".into()))?;
    let min = min_window_blocks();
    if (row.close_height as u32) < tip + min {
        return Err(ApiError::Validation(format!(
            "close height must be at least {} (current height {tip} + {min} blocks)",
            tip + min
        )));
    }
    transition(
        &state,
        &row,
        AuctionStatus::Open,
        Actor::Organiser,
        organiser,
        Some(tip),
    )
    .await?;
    let row = db::auction_by_code(&state.db, &code)
        .await?
        .ok_or(ApiError::NotFound)?;
    Ok(Json(db::auction_view(&state.db, &row, true).await?))
}

/// `POST /v1/auctions/{code}/cancel`: before opening only. Once open, a payment
/// can be on its way to the escrow before the scanner sees it, and a cancelled
/// escrow is never scanned again, so open auctions always run to close (#40).
pub async fn cancel(
    State(state): State<AppState>,
    Path(code): Path<String>,
    req: Signed,
) -> Result<Json<AuctionView>, ApiError> {
    let (organiser, row) = owned_auction(&state, &req, &code).await?;
    // A fee buffer is already in the escrow, and a cancelled escrow isn't
    // watched, so cancelling would strand it. Opening and letting the auction
    // close unsold returns it with the payout.
    if row.status == AuctionStatus::Ready && row.fee_buffer_zat > 0 {
        return Err(ApiError::conflict(
            "fee_buffer_received",
            "the fee buffer is already in the escrow, and a cancelled escrow isn't watched, so \
             cancelling would strand it. Open the auction instead: if nobody bids, it closes \
             unsold and the buffer returns with the payout",
        ));
    }
    if row.status == AuctionStatus::Open {
        return Err(ApiError::conflict(
            "already_open",
            "an open auction can't be cancelled: a bid may already be on its way to the escrow. \
             It runs to its close height, and every bid that doesn't win is refunded",
        ));
    }
    transition(
        &state,
        &row,
        AuctionStatus::Cancelled,
        Actor::Organiser,
        organiser,
        None,
    )
    .await?;
    let row = db::auction_by_code(&state.db, &code)
        .await?
        .ok_or(ApiError::NotFound)?;
    Ok(Json(db::auction_view(&state.db, &row, true).await?))
}

/// `DELETE /v1/auctions/{code}`: drafts only.
pub async fn delete_draft(
    State(state): State<AppState>,
    Path(code): Path<String>,
    req: Signed,
) -> Result<StatusCode, ApiError> {
    let (organiser, row) = owned_auction(&state, &req, &code).await?;
    if row.status != AuctionStatus::Draft {
        return Err(ApiError::conflict(
            "not_draft",
            "only drafts can be deleted; cancel instead",
        ));
    }
    let mut tx = state.db.begin().await?;
    let deleted = sqlx::query("DELETE FROM auctions WHERE id = $1 AND status = 'draft'")
        .bind(row.id)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    if deleted == 0 {
        return Err(ApiError::conflict(
            "status_changed",
            "the auction changed; reload and retry",
        ));
    }
    db::audit(
        &mut *tx,
        None,
        "organiser",
        Some(organiser),
        "auction.deleted",
        json!({ "code": row.code }),
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

/// `POST /v1/auctions/{code}/publish`: make the result public and reveal the
/// escrow's incoming viewing key so anyone can recompute it (PRD AC6). If the
/// organiser doesn't, the coordinator does at the auction's `publish_by`
/// deadline (`closer::publish_overdue`).
pub async fn publish(
    State(state): State<AppState>,
    Path(code): Path<String>,
    req: Signed,
) -> Result<Json<AuctionView>, ApiError> {
    let (organiser, row) = owned_auction(&state, &req, &code).await?;
    publish_result(&state, &row, "organiser", Some(organiser)).await?;
    let row = db::auction_by_code(&state.db, &code)
        .await?
        .ok_or(ApiError::NotFound)?;
    Ok(Json(db::auction_view(&state.db, &row, true).await?))
}

/// Publish a closed auction's result: store the escrow's UIVK, move it to
/// `published` and audit-log who did it (`organiser`, or `system` at the
/// deadline). `409 status_changed` if it is no longer closed.
pub(crate) async fn publish_result(
    state: &AppState,
    row: &AuctionRow,
    actor_kind: &str,
    actor_id: Option<Uuid>,
) -> Result<(), ApiError> {
    if !can_transition(row.status, AuctionStatus::Published, Actor::Organiser) {
        return Err(invalid_transition(row.status, AuctionStatus::Published));
    }
    let data_key = state
        .settings
        .data_key
        .clone()
        .ok_or_else(|| ApiError::Unavailable("SF_DATA_KEY is not configured".into()))?;
    let ufvk: Option<String> = sqlx::query_scalar(
        "SELECT pgp_sym_decrypt(escrow_ufvk_enc, $2) FROM auctions WHERE id = $1",
    )
    .bind(row.id)
    .bind(&data_key)
    .fetch_one(&state.db)
    .await?;
    let ufvk = ufvk
        .ok_or_else(|| ApiError::Internal(anyhow::anyhow!("auction has no escrow viewing key")))?;
    let params = validate::params_for(row.network);
    let uivk = zcash_keys::keys::UnifiedFullViewingKey::decode(&params, &ufvk)
        .map_err(|e| ApiError::Internal(anyhow::anyhow!("stored UFVK does not decode: {e}")))?
        .to_unified_incoming_viewing_key()
        .encode(&params)
        .map_err(|e| ApiError::Internal(anyhow::anyhow!("UIVK encoding failed: {e:?}")))?;

    let mut tx = state.db.begin().await?;
    let moved = sqlx::query(
        "UPDATE auctions SET status = 'published', escrow_ivk = $1, published_at = now(), updated_at = now() \
         WHERE id = $2 AND status = 'closed'",
    )
    .bind(&uivk)
    .bind(row.id)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if moved == 0 {
        return Err(ApiError::conflict(
            "status_changed",
            "the auction changed; reload and retry",
        ));
    }
    db::audit(
        &mut *tx,
        Some(row.id),
        actor_kind,
        actor_id,
        "auction.transition",
        json!({ "from": row.status, "to": AuctionStatus::Published }),
    )
    .await?;
    tx.commit().await?;
    Ok(())
}
