//! Trustee join and DKG relay.
//!
//! The coordinator relays packages but never sees secrets: round 1 packages
//! are signed by the sending trustee, and round 2 packages are also sealed to
//! the recipient's X25519 key. Round 2 also carries each trustee's
//! contribution to the escrow's ZIP 2005 `sk`, so only the trustees learn it.
//! Each trustee then reports its public key package, a commitment to `sk`,
//! and `nk ‖ qk` from `sk`. When all three agree, the coordinator builds the
//! escrow's viewing key and address from them (`rivk` follows from `qk`, as
//! ZIP 2005 requires), and seals `nk ‖ rivk` to each trustee for the browser
//! signer. Each trustee rebuilds the address from its own group key and `sk`
//! and signs an attestation over it (`verify_escrow`); the auction can't open
//! until all three have.

use std::collections::BTreeSet;

use axum::{
    extract::{Path, State},
    Json,
};
use sealforge_api::{
    auth::{
        valid_published_at, verify_dkg_package, verify_escrow_attestation, verify_trustee_cert,
    },
    types::{
        AuctionStatus, CompleteDkg, DkgPackage, DkgState, DkgStatus, DkgTrustee, JoinAsTrustee,
        PostRound1, PostRound2, TrusteeIdentityCert, TrusteeJoined, VerifyEscrow,
    },
};
use sealforge_escrow::{
    address, dkg as frost_dkg, frost::keys::PublicKeyPackage, zip2005::ViewParts, Threshold,
};
use serde_json::json;
use sqlx::FromRow;
use uuid::Uuid;

use crate::{
    auth::Signed,
    codes,
    db::{self, AuctionRow},
    error::ApiError,
    lifecycle::{can_transition, Actor},
    validate, AppState,
};

#[derive(Debug, FromRow)]
struct TrusteeRow {
    id: Uuid,
    slot: i16,
    label: String,
    pubkey: Option<Vec<u8>>,
    enc_pubkey: Option<Vec<u8>>,
    dkg_status: DkgStatus,
    public_key_package: Option<Vec<u8>>,
    escrow_view_sealed: Option<Vec<u8>>,
    escrow_verified: bool,
}

#[derive(Debug, FromRow)]
struct PackageRow {
    from_slot: i16,
    to_slot: Option<i16>,
    payload: Vec<u8>,
    signature: Vec<u8>,
}

impl From<PackageRow> for DkgPackage {
    fn from(p: PackageRow) -> Self {
        Self {
            from_slot: p.from_slot as u16,
            to_slot: p.to_slot.map(|s| s as u16),
            payload: hex::encode(p.payload),
            signature: hex::encode(p.signature),
        }
    }
}

fn decode_hex<const N: usize>(value: &str, what: &str) -> Result<[u8; N], ApiError> {
    hex::decode(value)
        .ok()
        .and_then(|b| b.try_into().ok())
        .ok_or_else(|| ApiError::BadRequest(format!("{what} must be {N} bytes of hex")))
}

fn decode_payload(value: &str) -> Result<Vec<u8>, ApiError> {
    let bytes =
        hex::decode(value).map_err(|_| ApiError::BadRequest("payload must be hex".into()))?;
    if bytes.is_empty() || bytes.len() > 16 * 1024 {
        return Err(ApiError::BadRequest(
            "payload must be 1 byte to 16 KiB".into(),
        ));
    }
    Ok(bytes)
}

const THRESHOLD: Threshold = Threshold {
    min_signers: 2,
    max_signers: 3,
};

async fn trustees_of(state: &AppState, auction_id: Uuid) -> Result<Vec<TrusteeRow>, ApiError> {
    Ok(sqlx::query_as(
        "SELECT id, slot, label, pubkey, enc_pubkey, dkg_status, public_key_package, \
         escrow_view_sealed, escrow_verified_at IS NOT NULL AS escrow_verified \
         FROM trustees WHERE auction_id = $1 ORDER BY slot",
    )
    .bind(auction_id)
    .fetch_all(&state.db)
    .await?)
}

/// The auction and the caller's trustee row. Non-trustees get 404.
async fn as_trustee(
    state: &AppState,
    req: &Signed,
    code: &str,
) -> Result<(AuctionRow, TrusteeRow, Vec<TrusteeRow>), ApiError> {
    let auction = db::auction_by_code(&state.db, code)
        .await?
        .ok_or(ApiError::NotFound)?;
    let trustees = trustees_of(state, auction.id).await?;
    let me = trustees
        .iter()
        .find(|t| t.pubkey.as_deref() == Some(&req.pubkey[..]))
        .ok_or(ApiError::NotFound)?;
    let me = TrusteeRow {
        id: me.id,
        slot: me.slot,
        label: me.label.clone(),
        pubkey: me.pubkey.clone(),
        enc_pubkey: me.enc_pubkey.clone(),
        dkg_status: me.dkg_status,
        public_key_package: me.public_key_package.clone(),
        escrow_view_sealed: me.escrow_view_sealed.clone(),
        escrow_verified: me.escrow_verified,
    };
    Ok((auction, me, trustees))
}

fn require_dkg(auction: &AuctionRow) -> Result<(), ApiError> {
    if auction.status == AuctionStatus::Dkg {
        Ok(())
    } else {
        Err(ApiError::conflict(
            "not_in_dkg",
            format!(
                "key generation is not running (auction is {:?})",
                auction.status
            )
            .to_lowercase(),
        ))
    }
}

/// Serialize DKG writes per auction. Trustees run concurrently; without this,
/// two finishing at once each hold their own row and wait on the other's.
async fn lock_auction(tx: &mut sqlx::PgConnection, auction_id: Uuid) -> Result<(), ApiError> {
    sqlx::query("SELECT 1 FROM auctions WHERE id = $1 FOR UPDATE")
        .bind(auction_id)
        .execute(&mut *tx)
        .await?;
    Ok(())
}

async fn system_transition(
    tx: &mut sqlx::PgConnection,
    auction: &AuctionRow,
    from: AuctionStatus,
    to: AuctionStatus,
) -> Result<(), ApiError> {
    debug_assert!(can_transition(from, to, Actor::System));
    let moved = sqlx::query(
        "UPDATE auctions SET status = $1, updated_at = now() WHERE id = $2 AND status = $3",
    )
    .bind(to)
    .bind(auction.id)
    .bind(from)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if moved == 0 {
        return Err(ApiError::conflict(
            "status_changed",
            "the auction changed; retry",
        ));
    }
    db::audit(
        &mut *tx,
        Some(auction.id),
        "system",
        None,
        "auction.transition",
        json!({ "from": from, "to": to }),
    )
    .await
}

/// `POST /v1/trustees/join`: claim a slot with a one-time invite code.
pub async fn join(
    State(state): State<AppState>,
    req: Signed,
) -> Result<Json<TrusteeJoined>, ApiError> {
    let input: JoinAsTrustee = req.json()?;
    let enc_pubkey = decode_hex::<32>(&input.enc_pubkey, "enc_pubkey")?;

    let mut tx = state.db.begin().await?;
    let slot: Option<(Uuid, Uuid, i16, String)> = sqlx::query_as(
        "SELECT t.id, t.auction_id, t.slot, t.label FROM trustees t JOIN auctions a ON a.id = t.auction_id \
         WHERE t.invite_code_hash = $1 AND t.pubkey IS NULL AND a.status = 'draft' FOR UPDATE OF t, a",
    )
    .bind(codes::sha256(&input.invite_code))
    .fetch_optional(&mut *tx)
    .await?;
    // Same error for unknown, used and expired invites.
    let (trustee_id, auction_id, slot, label) =
        slot.ok_or_else(|| ApiError::Unauthorized("invalid or already used invite code".into()))?;

    let joined = sqlx::query(
        "UPDATE trustees SET pubkey = $1, enc_pubkey = $2, joined_at = now() WHERE id = $3 \
         AND NOT EXISTS (SELECT 1 FROM trustees WHERE auction_id = $4 AND pubkey = $1)",
    )
    .bind(&req.pubkey[..])
    .bind(&enc_pubkey[..])
    .bind(trustee_id)
    .bind(auction_id)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if joined == 0 {
        return Err(ApiError::conflict(
            "already_trustee",
            "this key already holds a slot in this auction",
        ));
    }
    db::audit(
        &mut *tx,
        Some(auction_id),
        "trustee",
        Some(trustee_id),
        "trustee.joined",
        json!({ "slot": slot }),
    )
    .await?;

    let waiting: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM trustees WHERE auction_id = $1 AND pubkey IS NULL",
    )
    .bind(auction_id)
    .fetch_one(&mut *tx)
    .await?;
    let code: String = sqlx::query_scalar("SELECT code FROM auctions WHERE id = $1")
        .bind(auction_id)
        .fetch_one(&mut *tx)
        .await?;
    if waiting == 0 {
        let auction = db::auction_by_code(&mut *tx, &code)
            .await?
            .ok_or(ApiError::NotFound)?;
        system_transition(&mut tx, &auction, AuctionStatus::Draft, AuctionStatus::Dkg).await?;
    }
    tx.commit().await?;

    Ok(Json(TrusteeJoined {
        auction_code: code,
        slot: slot as u16,
        label,
        min_signers: THRESHOLD.min_signers,
        max_signers: THRESHOLD.max_signers,
    }))
}

/// `GET /v1/auctions/{code}/dkg`
pub async fn state(
    State(state): State<AppState>,
    Path(code): Path<String>,
    req: Signed,
) -> Result<Json<DkgState>, ApiError> {
    let (auction, me, trustees) = as_trustee(&state, &req, &code).await?;
    let round1: Vec<PackageRow> = sqlx::query_as(
        "SELECT from_slot, to_slot, payload, signature FROM dkg_packages WHERE auction_id = $1 AND round = 1 ORDER BY from_slot",
    )
    .bind(auction.id)
    .fetch_all(&state.db)
    .await?;
    let round2: Vec<PackageRow> = sqlx::query_as(
        "SELECT from_slot, to_slot, payload, signature FROM dkg_packages \
         WHERE auction_id = $1 AND round = 2 AND to_slot = $2 ORDER BY from_slot",
    )
    .bind(auction.id)
    .bind(me.slot)
    .fetch_all(&state.db)
    .await?;
    let birthday: Option<i32> =
        sqlx::query_scalar("SELECT escrow_birthday_height FROM auctions WHERE id = $1")
            .bind(auction.id)
            .fetch_one(&state.db)
            .await?;
    Ok(Json(DkgState {
        auction_code: auction.code.clone(),
        auction_status: auction.status,
        my_slot: me.slot as u16,
        min_signers: THRESHOLD.min_signers,
        max_signers: THRESHOLD.max_signers,
        trustees: trustees
            .into_iter()
            .map(|t| DkgTrustee {
                slot: t.slot as u16,
                label: t.label,
                pubkey: t.pubkey.map(hex::encode),
                enc_pubkey: t.enc_pubkey.map(hex::encode),
                dkg_status: t.dkg_status,
                escrow_verified: t.escrow_verified,
            })
            .collect(),
        round1: round1.into_iter().map(Into::into).collect(),
        round2_for_me: round2.into_iter().map(Into::into).collect(),
        escrow_ua: auction.escrow_ua,
        escrow_view_secret_for_me: me.escrow_view_sealed.map(hex::encode),
        escrow_birthday_height: birthday.map(|h| h.max(0) as u32),
    }))
}

async fn store_package(
    tx: &mut sqlx::PgConnection,
    auction_id: Uuid,
    round: i16,
    from_slot: i16,
    to_slot: Option<i16>,
    payload: &[u8],
    signature: &[u8; 64],
) -> Result<(), ApiError> {
    let inserted = sqlx::query(
        "INSERT INTO dkg_packages (auction_id, round, from_slot, to_slot, payload, signature) \
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING",
    )
    .bind(auction_id)
    .bind(round)
    .bind(from_slot)
    .bind(to_slot)
    .bind(payload)
    .bind(&signature[..])
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if inserted == 0 {
        // Idempotent retries are fine; a different package for the same slot is not.
        let existing: Vec<u8> = sqlx::query_scalar(
            "SELECT payload FROM dkg_packages WHERE auction_id = $1 AND round = $2 AND from_slot = $3 \
             AND to_slot IS NOT DISTINCT FROM $4",
        )
        .bind(auction_id)
        .bind(round)
        .bind(from_slot)
        .bind(to_slot)
        .fetch_one(&mut *tx)
        .await?;
        if existing != payload {
            return Err(ApiError::conflict(
                "package_exists",
                "a different package was already submitted",
            ));
        }
    }
    Ok(())
}

/// `POST /v1/auctions/{code}/dkg/round1`
pub async fn round1(
    State(state): State<AppState>,
    Path(code): Path<String>,
    req: Signed,
) -> Result<Json<DkgState>, ApiError> {
    let (auction, me, _) = as_trustee(&state, &req, &code).await?;
    require_dkg(&auction)?;
    let input: PostRound1 = req.json()?;
    let payload = decode_payload(&input.payload)?;
    let signature = decode_hex::<64>(&input.signature, "signature")?;
    if !verify_dkg_package(
        &req.pubkey,
        &signature,
        &auction.code,
        1,
        me.slot as u16,
        None,
        &payload,
    ) {
        return Err(ApiError::BadRequest(
            "package signature does not verify".into(),
        ));
    }

    let mut tx = state.db.begin().await?;
    lock_auction(&mut tx, auction.id).await?;
    store_package(&mut tx, auction.id, 1, me.slot, None, &payload, &signature).await?;
    sqlx::query(
        "UPDATE trustees SET dkg_status = 'round1' WHERE id = $1 AND dkg_status = 'invited'",
    )
    .bind(me.id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    self::state(State(state), Path(code), req).await
}

/// `POST /v1/auctions/{code}/dkg/round2`: one sealed package per other trustee.
pub async fn round2(
    State(state): State<AppState>,
    Path(code): Path<String>,
    req: Signed,
) -> Result<Json<DkgState>, ApiError> {
    let (auction, me, trustees) = as_trustee(&state, &req, &code).await?;
    require_dkg(&auction)?;
    let round1_count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM dkg_packages WHERE auction_id = $1 AND round = 1")
            .bind(auction.id)
            .fetch_one(&state.db)
            .await?;
    if round1_count != trustees.len() as i64 {
        return Err(ApiError::conflict(
            "round1_incomplete",
            "waiting for every trustee's round 1 package",
        ));
    }

    let input: PostRound2 = req.json()?;
    let expected: BTreeSet<u16> = trustees
        .iter()
        .map(|t| t.slot as u16)
        .filter(|s| *s != me.slot as u16)
        .collect();
    let got: BTreeSet<u16> = input.packages.iter().map(|p| p.to_slot).collect();
    if got != expected || input.packages.len() != expected.len() {
        return Err(ApiError::BadRequest(
            "send exactly one round 2 package to each other trustee".into(),
        ));
    }

    let mut tx = state.db.begin().await?;
    lock_auction(&mut tx, auction.id).await?;
    for package in &input.packages {
        let payload = decode_payload(&package.payload)?;
        let signature = decode_hex::<64>(&package.signature, "signature")?;
        if !verify_dkg_package(
            &req.pubkey,
            &signature,
            &auction.code,
            2,
            me.slot as u16,
            Some(package.to_slot),
            &payload,
        ) {
            return Err(ApiError::BadRequest(
                "package signature does not verify".into(),
            ));
        }
        store_package(
            &mut tx,
            auction.id,
            2,
            me.slot,
            Some(package.to_slot as i16),
            &payload,
            &signature,
        )
        .await?;
    }
    sqlx::query("UPDATE trustees SET dkg_status = 'round2' WHERE id = $1 AND dkg_status IN ('invited', 'round1')")
        .bind(me.id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    self::state(State(state), Path(code), req).await
}

/// `POST /v1/auctions/{code}/dkg/complete`: report the derived public key package.
/// The last of the three reports derives the escrow and makes the auction ready.
pub async fn complete(
    State(state): State<AppState>,
    Path(code): Path<String>,
    req: Signed,
) -> Result<Json<DkgState>, ApiError> {
    let (auction, me, _) = as_trustee(&state, &req, &code).await?;
    require_dkg(&auction)?;
    let input: CompleteDkg = req.json()?;
    let reported = decode_payload(&input.public_key_package)?;
    let sk_commitment: [u8; 32] = decode_hex(&input.sk_commitment, "sk_commitment")?;
    let view_parts: [u8; 64] = decode_hex(&input.view_parts, "view_parts")?;
    PublicKeyPackage::deserialize(&reported)
        .map_err(|_| ApiError::BadRequest("invalid public key package".into()))?;
    let data_key = state
        .settings
        .data_key
        .clone()
        .ok_or_else(|| ApiError::Unavailable("SF_DATA_KEY is not configured".into()))?;

    let mut tx = state.db.begin().await?;
    lock_auction(&mut tx, auction.id).await?;
    // Another trustee's report may have finished the DKG while we waited for the
    // lock. A repeat report of the same group key is then a no-op, not an error.
    let (status, group_key): (AuctionStatus, Option<Vec<u8>>) =
        sqlx::query_as("SELECT status, escrow_group_key FROM auctions WHERE id = $1")
            .bind(auction.id)
            .fetch_one(&mut *tx)
            .await?;
    if status != AuctionStatus::Dkg {
        let reported_key = frost_dkg::group_key_bytes(
            &PublicKeyPackage::deserialize(&reported).map_err(|e| ApiError::Internal(e.into()))?,
        )
        .map_err(|e| ApiError::Internal(e.into()))?;
        if group_key.as_deref() != Some(&reported_key[..]) {
            return Err(ApiError::conflict(
                "dkg_mismatch",
                "this key share doesn't match the escrow's group key",
            ));
        }
        tx.commit().await?;
        return self::state(State(state), Path(code), req).await;
    }
    sqlx::query(
        "UPDATE trustees SET dkg_status = 'complete', public_key_package = $1, sk_commitment = $2, \
         escrow_view_parts_enc = pgp_sym_encrypt_bytea($3, $4) WHERE id = $5",
    )
    .bind(&reported)
    .bind(&sk_commitment[..])
    .bind(&view_parts[..])
    .bind(&data_key)
    .bind(me.id)
    .execute(&mut *tx)
    .await?;

    #[derive(FromRow)]
    struct Report {
        public_key_package: Option<Vec<u8>>,
        sk_commitment: Option<Vec<u8>>,
        view_parts: Option<Vec<u8>>,
    }
    let reports: Vec<Report> = sqlx::query_as(
        "SELECT public_key_package, sk_commitment, \
         pgp_sym_decrypt_bytea(escrow_view_parts_enc, $2) AS view_parts \
         FROM trustees WHERE auction_id = $1 FOR UPDATE",
    )
    .bind(auction.id)
    .bind(&data_key)
    .fetch_all(&mut *tx)
    .await?;
    if reports.iter().all(|r| r.public_key_package.is_some()) {
        // ZIP 2005: all participants must obtain the same ak, nk and rivk. The
        // same group key, the same commitment to sk and the same nk and qk
        // from every trustee show they do.
        let distinct = |f: fn(&Report) -> &Option<Vec<u8>>| {
            reports.iter().map(f).collect::<BTreeSet<_>>().len()
        };
        let agreed = distinct(|r| &r.public_key_package) == 1
            && distinct(|r| &r.sk_commitment) == 1
            && distinct(|r| &r.view_parts) == 1
            && reports
                .iter()
                .all(|r| r.sk_commitment.is_some() && r.view_parts.is_some());
        if !agreed {
            db::audit(
                &mut *tx,
                Some(auction.id),
                "system",
                None,
                "dkg.mismatch",
                json!({}),
            )
            .await?;
            tx.commit().await?;
            return Err(ApiError::conflict(
                "dkg_mismatch",
                "trustees derived different group keys or escrow keys; the DKG must be restarted",
            ));
        }
        let view_parts: [u8; 64] = reports[0]
            .view_parts
            .as_deref()
            .and_then(|b| b.try_into().ok())
            .ok_or_else(|| {
                ApiError::Internal(anyhow::anyhow!("view parts have the wrong length"))
            })?;
        let pubkeys =
            PublicKeyPackage::deserialize(&reported).map_err(|e| ApiError::Internal(e.into()))?;
        let ak = frost_dkg::group_key_bytes(&pubkeys).map_err(|e| ApiError::Internal(e.into()))?;
        let fvk = address::escrow_fvk_zip2005(&ak, &ViewParts::from_bytes(&view_parts)).map_err(
            |_| {
                ApiError::conflict(
                    "dkg_mismatch",
                    "the trustees' escrow keys don't make a valid viewing key; the DKG must be \
                     restarted",
                )
            },
        )?;
        let params = validate::params_for(auction.network);
        let escrow_ua =
            address::escrow_address(&fvk, &params).map_err(|e| ApiError::Internal(e.into()))?;
        let (ufvk, _uivk) =
            address::escrow_view_keys(&fvk, &params).map_err(|e| ApiError::Internal(e.into()))?;

        sqlx::query(
            "UPDATE auctions SET escrow_ua = $1, escrow_ufvk_enc = pgp_sym_encrypt($2, $3), escrow_group_key = $4, \
             escrow_birthday_height = $6, updated_at = now() WHERE id = $5",
        )
        .bind(&escrow_ua)
        .bind(&ufvk)
        .bind(&data_key)
        .bind(&ak[..])
        .bind(auction.id)
        .bind(state.chain_tip().map(|h| h as i32))
        .execute(&mut *tx)
        .await?;
        // The encrypted UFVK now holds the same viewing power.
        sqlx::query("UPDATE trustees SET escrow_view_parts_enc = NULL WHERE auction_id = $1")
            .bind(auction.id)
            .execute(&mut *tx)
            .await?;
        // Seal nk || rivk to each trustee for the browser signer, which checks
        // that they give the address its trustee attested. The CLI derives them
        // from its own sk.
        let view_secret = address::view_secret(&fvk);
        let recipients: Vec<(Uuid, Option<Vec<u8>>)> =
            sqlx::query_as("SELECT id, enc_pubkey FROM trustees WHERE auction_id = $1")
                .bind(auction.id)
                .fetch_all(&mut *tx)
                .await?;
        for (trustee_id, enc_pubkey) in recipients {
            let enc_pubkey: [u8; 32] =
                enc_pubkey.and_then(|k| k.try_into().ok()).ok_or_else(|| {
                    ApiError::Internal(anyhow::anyhow!("trustee without an encryption key"))
                })?;
            let sealed = crypto_box::PublicKey::from(enc_pubkey)
                .seal(&mut crypto_box::aead::OsRng, &view_secret)
                .map_err(|_| {
                    ApiError::Internal(anyhow::anyhow!("sealing the escrow view secret failed"))
                })?;
            sqlx::query("UPDATE trustees SET escrow_view_sealed = $1 WHERE id = $2")
                .bind(&sealed)
                .bind(trustee_id)
                .execute(&mut *tx)
                .await?;
        }
        sqlx::query("DELETE FROM dkg_packages WHERE auction_id = $1")
            .bind(auction.id)
            .execute(&mut *tx)
            .await?;
        system_transition(&mut tx, &auction, AuctionStatus::Dkg, AuctionStatus::Ready).await?;
    }
    tx.commit().await?;
    self::state(State(state), Path(code), req).await
}

/// `POST /v1/auctions/{code}/dkg/verify-escrow`: a trustee attests that it
/// rebuilt the escrow address from its own copy of the group key. The organiser
/// can't open the auction until every trustee has.
pub async fn verify_escrow(
    State(state): State<AppState>,
    Path(code): Path<String>,
    req: Signed,
) -> Result<Json<DkgState>, ApiError> {
    let (auction, me, _) = as_trustee(&state, &req, &code).await?;
    if auction.status != AuctionStatus::Ready {
        return Err(ApiError::conflict(
            "not_ready",
            "the escrow can be verified once key generation completes, before the auction opens",
        ));
    }
    let input: VerifyEscrow = req.json()?;
    let signature = decode_hex::<64>(&input.signature, "signature")?;
    let escrow_ua = auction
        .escrow_ua
        .as_deref()
        .ok_or_else(|| ApiError::Internal(anyhow::anyhow!("ready auction without an escrow")))?;
    if input.escrow_ua != escrow_ua {
        db::audit(
            &state.db,
            Some(auction.id),
            "trustee",
            Some(me.id),
            "dkg.escrow_mismatch",
            json!({ "slot": me.slot }),
        )
        .await?;
        return Err(ApiError::conflict(
            "escrow_mismatch",
            "the address you derived doesn't match the escrow address",
        ));
    }
    let pubkey: [u8; 32] = me
        .pubkey
        .clone()
        .and_then(|k| k.try_into().ok())
        .ok_or(ApiError::NotFound)?;
    if !verify_escrow_attestation(
        &pubkey,
        &signature,
        &auction.code,
        me.slot as u16,
        escrow_ua,
    ) {
        return Err(ApiError::BadRequest(
            "attestation signature does not verify".into(),
        ));
    }
    sqlx::query(
        "UPDATE trustees SET escrow_attestation = $1, escrow_verified_at = now() \
         WHERE id = $2 AND escrow_verified_at IS NULL",
    )
    .bind(&signature[..])
    .bind(me.id)
    .execute(&state.db)
    .await?;
    self::state(State(state), Path(code), req).await
}

/// `POST /v1/auctions/{code}/trustee-identity`: the trustee's long-term key
/// vouching for its key in this auction (stream 4). Checked here so a bad
/// certificate is never published; bidders check it again. Fixed once set,
/// and one long-term key may hold only one seat per auction.
pub async fn certify(
    State(state): State<AppState>,
    Path(code): Path<String>,
    req: Signed,
) -> Result<Json<DkgState>, ApiError> {
    let (auction, me, _) = as_trustee(&state, &req, &code).await?;
    if matches!(
        auction.status,
        AuctionStatus::Settled | AuctionStatus::Cancelled
    ) {
        return Err(ApiError::conflict(
            "auction_over",
            "this auction is over; certify before it settles",
        ));
    }
    let input: TrusteeIdentityCert = req.json()?;
    let identity = decode_hex::<32>(&input.pubkey, "pubkey")?;
    let signature = decode_hex::<64>(&input.signature, "signature")?;
    if !valid_published_at(&input.published_at) {
        return Err(ApiError::BadRequest(
            "published_at must be a URL or handle: 1 to 200 printable characters, no spaces".into(),
        ));
    }
    if !verify_trustee_cert(
        &identity,
        &signature,
        &auction.code,
        me.slot as u16,
        &req.pubkey,
        &input.published_at,
    ) {
        return Err(ApiError::BadRequest(
            "the certificate doesn't verify under that long-term key".into(),
        ));
    }
    let mut tx = state.db.begin().await?;
    sqlx::query("SELECT 1 FROM auctions WHERE id = $1 FOR UPDATE")
        .bind(auction.id)
        .execute(&mut *tx)
        .await?;
    let (current, other_seat): (Option<Vec<u8>>, bool) = sqlx::query_as(
        "SELECT (SELECT identity_pubkey FROM trustees WHERE id = $1), \
                EXISTS (SELECT 1 FROM trustees WHERE auction_id = $2 AND identity_pubkey = $3 AND id <> $1)",
    )
    .bind(me.id)
    .bind(auction.id)
    .bind(&identity[..])
    .fetch_one(&mut *tx)
    .await?;
    if other_seat {
        return Err(ApiError::conflict(
            "identity_in_use",
            "this long-term key already vouches for another trustee seat in this auction",
        ));
    }
    match current {
        Some(existing) if existing != identity => {
            return Err(ApiError::conflict(
                "identity_fixed",
                "this seat is already certified by another long-term key",
            ))
        }
        Some(_) => {}
        None => {
            sqlx::query(
                "UPDATE trustees SET identity_pubkey = $2, identity_published_at = $3, identity_cert = $4 \
                 WHERE id = $1",
            )
            .bind(me.id)
            .bind(&identity[..])
            .bind(&input.published_at)
            .bind(&signature[..])
            .execute(&mut *tx)
            .await?;
            db::audit(
                &mut *tx,
                Some(auction.id),
                "trustee",
                Some(me.id),
                "trustee.certified",
                json!({ "slot": me.slot }),
            )
            .await?;
        }
    }
    tx.commit().await?;
    self::state(State(state), Path(code), req).await
}
