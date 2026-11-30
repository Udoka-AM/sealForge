//! API integration tests against a real Postgres (each test gets a fresh
//! database via `sqlx::test`). Run with DATABASE_URL pointing at a server the
//! user can create databases on, e.g. the docker compose Postgres.

use axum::{
    body::Body,
    http::{header, Method, Request, StatusCode},
    Router,
};
use ed25519_dalek::SigningKey;
use http_body_util::BodyExt;
use sealforge_api::{
    auth::sign_request,
    types::{AuctionStatus, AuctionView, CreatedAuction},
};
use sealforge_coordinator::{routes, AppState, Settings};
use serde_json::{json, Value};
use sqlx::PgPool;

const INVITE: &str = "test-invite";
/// A testnet UA with an Orchard receiver (throwaway key).
const TESTNET_UA: &str = "utest10wa7f6qs6jevt8pl9vezqtrnm9qdkcccdyjtsam4sqgyq4mwvnvxaen2nnsd0yu47qh6a6s0payftzz4h86c6caev4qguam3huf3z7yu";

struct Api {
    app: Router,
    state: AppState,
}

impl Api {
    fn new(db: PgPool) -> Self {
        let state = AppState::new(
            db,
            Settings {
                invite_codes: vec![INVITE.into()],
                data_key: Some("test-data-key".into()),
                ..Default::default()
            },
        );
        Self {
            app: routes::router(state.clone()),
            state,
        }
    }

    async fn send(&self, req: Request<Body>) -> (StatusCode, Value) {
        use tower::ServiceExt;
        let res = self.app.clone().oneshot(req).await.unwrap();
        let status = res.status();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        let body = if bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&bytes).unwrap()
        };
        (status, body)
    }

    fn signed_at(
        key: &SigningKey,
        method: Method,
        path: &str,
        body: Option<Value>,
        ts: i64,
        nonce: [u8; 16],
    ) -> Request<Body> {
        let bytes = body.map(|b| b.to_string().into_bytes()).unwrap_or_default();
        let auth = sign_request(key, method.as_str(), path, ts, &nonce, &bytes);
        Request::builder()
            .method(method)
            .uri(path)
            .header(header::AUTHORIZATION, auth)
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(bytes))
            .unwrap()
    }

    async fn signed(
        &self,
        key: &SigningKey,
        method: Method,
        path: &str,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64;
        let nonce: [u8; 16] = rand::random();
        self.send(Self::signed_at(key, method, path, body, now, nonce))
            .await
    }

    async fn public(&self, path: &str) -> (StatusCode, Value) {
        self.send(Request::get(path).body(Body::empty()).unwrap())
            .await
    }

    async fn register(&self, key: &SigningKey) {
        let (status, _) = self
            .signed(
                key,
                Method::POST,
                "/v1/organisers",
                Some(json!({ "display_name": "Org", "invite_code": INVITE })),
            )
            .await;
        assert_eq!(status, StatusCode::CREATED);
    }

    async fn create_auction(&self, key: &SigningKey) -> CreatedAuction {
        let (status, body) = self
            .signed(key, Method::POST, "/v1/auctions", Some(auction_input()))
            .await;
        assert_eq!(status, StatusCode::CREATED, "{body}");
        serde_json::from_value(body).unwrap()
    }
}

fn key(seed: u8) -> SigningKey {
    SigningKey::from_bytes(&[seed; 32])
}

fn auction_input() -> Value {
    json!({
        "title": "sealForge Zcon7 Pass",
        "description": "10 commemorative passes",
        "network": "testnet",
        "mode": "uniform_price",
        "quantity": 10,
        "reserve_zat": 1_000_000,
        "close_height": 4_000_000,
        "payout_ua": TESTNET_UA,
        "trustees": [
            { "slot": 1, "label": "Organiser" },
            { "slot": 2, "label": "Independent auditor" },
            { "slot": 3, "label": "Community signer" }
        ]
    })
}

/// Stand-in for DKG completion. Trustees have not yet verified the
/// escrow address; see [`mark_escrow_verified`].
async fn mark_ready_unverified(db: &PgPool, code: &str) {
    sqlx::query("UPDATE auctions SET status = 'ready', escrow_ua = $1 WHERE code = $2")
        .bind(TESTNET_UA)
        .bind(code)
        .execute(db)
        .await
        .unwrap();
}

/// Stand-in for every trustee attesting to the escrow address (the real flow
/// is covered in sealforge-cli's dkg_e2e).
async fn mark_escrow_verified(db: &PgPool, code: &str) {
    sqlx::query(
        "UPDATE trustees SET escrow_verified_at = now() \
         WHERE auction_id = (SELECT id FROM auctions WHERE code = $1)",
    )
    .bind(code)
    .execute(db)
    .await
    .unwrap();
}

async fn mark_ready(db: &PgPool, code: &str) {
    mark_ready_unverified(db, code).await;
    mark_escrow_verified(db, code).await;
}

#[sqlx::test(migrations = "../../migrations")]
async fn organiser_registration_requires_invite_and_rejects_replays(db: PgPool) {
    let api = Api::new(db);
    let k = key(1);

    let (status, body) = api
        .signed(
            &k,
            Method::POST,
            "/v1/organisers",
            Some(json!({ "display_name": "Org", "invite_code": "wrong" })),
        )
        .await;
    assert_eq!(status, StatusCode::FORBIDDEN, "{body}");

    let req = || {
        Api::signed_at(
            &k,
            Method::POST,
            "/v1/organisers",
            Some(json!({ "display_name": "Org", "invite_code": INVITE })),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_secs() as i64,
            [9; 16],
        )
    };
    assert_eq!(api.send(req()).await.0, StatusCode::CREATED);
    let (status, body) = api.send(req()).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED, "replayed nonce: {body}");

    let (status, body) = api
        .signed(
            &k,
            Method::POST,
            "/v1/organisers",
            Some(json!({ "display_name": "Org", "invite_code": INVITE })),
        )
        .await;
    assert_eq!(status, StatusCode::CONFLICT, "{body}");
    assert_eq!(body["code"], "already_registered");

    let (status, body) = api.signed(&k, Method::GET, "/v1/organisers/me", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["display_name"], "Org");
}

#[sqlx::test(migrations = "../../migrations")]
async fn rejects_bad_signatures_and_stale_timestamps(db: PgPool) {
    let api = Api::new(db);
    let (status, _) = api
        .send(
            Request::post("/v1/auctions")
                .body(Body::from("{}"))
                .unwrap(),
        )
        .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED, "unsigned");

    let stale = Api::signed_at(
        &key(1),
        Method::GET,
        "/v1/organisers/me",
        None,
        1_000,
        [1; 16],
    );
    assert_eq!(api.send(stale).await.0, StatusCode::UNAUTHORIZED);

    let mut tampered = Api::signed_at(
        &key(1),
        Method::POST,
        "/v1/auctions",
        Some(json!({ "a": 1 })),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64,
        [2; 16],
    );
    *tampered.body_mut() = Body::from(json!({ "a": 2 }).to_string());
    assert_eq!(api.send(tampered).await.0, StatusCode::UNAUTHORIZED);

    let (status, _) = api
        .signed(&key(5), Method::POST, "/v1/auctions", Some(auction_input()))
        .await;
    assert_eq!(status, StatusCode::FORBIDDEN, "unregistered key");
}

#[sqlx::test(migrations = "../../migrations")]
async fn create_validates_and_hides_drafts(db: PgPool) {
    let api = Api::new(db);
    let k = key(1);
    api.register(&k).await;

    let mut bad = auction_input();
    bad["payout_ua"] = json!("tmBsTi2xWTjUdEXnuTceL7fecEQKeWaPDJd");
    let (status, body) = api
        .signed(&k, Method::POST, "/v1/auctions", Some(bad))
        .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");

    let mut bad = auction_input();
    bad["trustees"] = json!([{ "slot": 1, "label": "A" }, { "slot": 2, "label": "B" }]);
    assert_eq!(
        api.signed(&k, Method::POST, "/v1/auctions", Some(bad))
            .await
            .0,
        StatusCode::UNPROCESSABLE_ENTITY
    );

    let created = api.create_auction(&k).await;
    let auction = &created.auction;
    assert!(sealforge_core::memo::is_valid_auction_code(&auction.code));
    assert_eq!(auction.status, AuctionStatus::Draft);
    assert_eq!(auction.trustees.len(), 3);
    assert_eq!(created.trustee_invites.len(), 3);
    assert!(auction.owner.is_some(), "owner sees payout fields");

    let (status, _) = api.public(&format!("/v1/auctions/{}", auction.code)).await;
    assert_eq!(status, StatusCode::NOT_FOUND, "drafts are not public");
    let (_, list) = api.public("/v1/auctions").await;
    assert_eq!(list, json!([]));

    let (status, body) = api
        .signed(&k, Method::GET, "/v1/console/auctions", None)
        .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body.as_array().unwrap().len(), 1);
}

#[sqlx::test(migrations = "../../migrations")]
async fn lifecycle_open_edit_and_cancel(db: PgPool) {
    let api = Api::new(db.clone());
    let k = key(1);
    api.register(&k).await;
    let code = api.create_auction(&k).await.auction.code;
    let path = format!("/v1/auctions/{code}");

    // Editable while a draft.
    let (status, body) = api
        .signed(&k, Method::PATCH, &path, Some(json!({ "quantity": 12 })))
        .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["quantity"], 12);

    // Can't open before DKG.
    let (status, body) = api
        .signed(&k, Method::POST, &format!("{path}/open"), None)
        .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["code"], "invalid_transition");

    // Ready, but no trustee has checked the escrow address yet.
    mark_ready_unverified(&db, &code).await;
    let (status, body) = api
        .signed(&k, Method::POST, &format!("{path}/open"), None)
        .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["code"], "escrow_unverified");
    mark_escrow_verified(&db, &code).await;

    // Chain height unknown → 503. Then a close height that's too soon → 422.
    assert_eq!(
        api.signed(&k, Method::POST, &format!("{path}/open"), None)
            .await
            .0,
        StatusCode::SERVICE_UNAVAILABLE
    );
    api.state.set_chain_tip(3_999_900);
    assert_eq!(
        api.signed(&k, Method::POST, &format!("{path}/open"), None)
            .await
            .0,
        StatusCode::UNPROCESSABLE_ENTITY
    );

    api.state.set_chain_tip(3_900_000);
    let (status, body) = api
        .signed(&k, Method::POST, &format!("{path}/open"), None)
        .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    let view: AuctionView = serde_json::from_value(body).unwrap();
    assert_eq!(view.status, AuctionStatus::Open);
    assert_eq!(view.open_height, Some(3_900_000));

    // Public now, without owner fields.
    let (status, body) = api.public(&path).await;
    assert_eq!(status, StatusCode::OK);
    assert!(body.get("owner").is_none());

    // No edits once open.
    let (status, body) = api
        .signed(&k, Method::PATCH, &path, Some(json!({ "quantity": 1 })))
        .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["code"], "not_editable");

    // Open auctions can't be cancelled, even before any bid is seen (#40).
    let (status, body) = api
        .signed(&k, Method::POST, &format!("{path}/cancel"), None)
        .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["code"], "already_open");

    // Before opening, cancelling works.
    let other = api.create_auction(&k).await.auction.code;
    mark_ready(&db, &other).await;
    let (status, body) = api
        .signed(
            &k,
            Method::POST,
            &format!("/v1/auctions/{other}/cancel"),
            None,
        )
        .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["status"], "cancelled");

    let log: i64 =
        sqlx::query_scalar("SELECT count(*) FROM audit_log WHERE action = 'auction.transition'")
            .fetch_one(&db)
            .await
            .unwrap();
    assert_eq!(log, 2);
}

#[sqlx::test(migrations = "../../migrations")]
async fn organisers_cannot_touch_each_others_auctions(db: PgPool) {
    let api = Api::new(db);
    let (alice, mallory) = (key(1), key(2));
    api.register(&alice).await;
    api.register(&mallory).await;
    let code = api.create_auction(&alice).await.auction.code;
    let path = format!("/v1/auctions/{code}");

    assert_eq!(
        api.signed(
            &mallory,
            Method::PATCH,
            &path,
            Some(json!({ "quantity": 1 }))
        )
        .await
        .0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        api.signed(&mallory, Method::DELETE, &path, None).await.0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        api.signed(&mallory, Method::GET, &format!("/v1/console{path}"), None)
            .await
            .0,
        StatusCode::NOT_FOUND
    );

    assert_eq!(
        api.signed(&alice, Method::DELETE, &path, None).await.0,
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        api.signed(&alice, Method::GET, &format!("/v1/console{path}"), None)
            .await
            .0,
        StatusCode::NOT_FOUND
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn open_auction_cannot_be_cancelled_while_a_bid_is_unscanned(db: PgPool) {
    let api = Api::new(db.clone());
    let k = key(1);
    api.register(&k).await;
    let code = api.create_auction(&k).await.auction.code;
    mark_ready(&db, &code).await;
    api.state.set_chain_tip(3_900_000);
    assert_eq!(
        api.signed(&k, Method::POST, &format!("/v1/auctions/{code}/open"), None)
            .await
            .0,
        StatusCode::OK
    );

    // A bid is in the mempool, or mined but not yet scanned: the coordinator
    // has no row for it. Cancelling now would leave it in an escrow nobody
    // scans or refunds (#40), so it's refused.
    let (status, body) = api
        .signed(
            &k,
            Method::POST,
            &format!("/v1/auctions/{code}/cancel"),
            None,
        )
        .await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(body["code"], "already_open");

    // The auction stays open and public, so the scanner keeps following it
    // and the bid is ingested (and, if it loses, refunded) as usual.
    let (status, body) = api.public(&format!("/v1/auctions/{code}")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["status"], "open");
}

#[sqlx::test(migrations = "../../migrations")]
async fn readiness_reports_chain_and_scanner_lag(db: PgPool) {
    let api = Api::new(db.clone());
    let get = || {
        Request::builder()
            .uri("/readyz")
            .body(Body::empty())
            .unwrap()
    };

    // No chain tip yet: the lightwallet server hasn't been reached.
    let (status, body) = api.send(get()).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["chain_tip"], Value::Null);

    api.state.set_chain_tip(1_000);
    let (status, body) = api.send(get()).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["scanner_lag_blocks"], Value::Null, "no live escrows");

    // A live escrow scanned to 990 trails by 10 blocks.
    sqlx::query("INSERT INTO organisers (display_name, pubkey) VALUES ('Org', $1)")
        .bind(&[7u8; 32][..])
        .execute(&db)
        .await
        .unwrap();
    sqlx::query(
        "WITH a AS (INSERT INTO auctions (code, organiser_id, title, network, close_height, payout_ua, status) \
         SELECT 'ABCDEFGH12', id, 'T', 'testnet', 2000, 'utest1x', 'open' FROM organisers RETURNING id) \
         INSERT INTO scanner_state (auction_id, last_height, last_hash) SELECT id, 990, '\\x00' FROM a",
    )
    .execute(&db)
    .await
    .unwrap();
    let (status, body) = api.send(get()).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["scanner_lag_blocks"], 10);
}

#[sqlx::test(migrations = "../../migrations")]
async fn admin_sets_the_fee_rate_before_the_auction_opens(db: PgPool) {
    const TOKEN: &str = "test-admin-token-0123456789abcdef0123";
    let state = AppState::new(
        db.clone(),
        Settings {
            invite_codes: vec![INVITE.into()],
            data_key: Some("test-data-key".into()),
            fee_ua: Some(TESTNET_UA.into()),
            admin_token_sha256: Some({
                use sha2::Digest;
                sha2::Sha256::digest(TOKEN.as_bytes()).into()
            }),
            ..Default::default()
        },
    );
    let api = Api {
        app: routes::router(state.clone()),
        state,
    };
    let k = key(1);
    api.register(&k).await;
    let code = api.create_auction(&k).await.auction.code;
    let path = format!("/v1/admin/auctions/{code}/fee");
    let put = |token: Option<&str>, bps: u16| {
        let mut req = Request::builder()
            .method(Method::PUT)
            .uri(&path)
            .header(header::CONTENT_TYPE, "application/json");
        if let Some(t) = token {
            req = req.header(header::AUTHORIZATION, format!("Bearer {t}"));
        }
        req.body(Body::from(json!({ "fee_bps": bps }).to_string()))
            .unwrap()
    };

    // No token, or the wrong one: refused. The organiser's own signature
    // doesn't help either.
    assert_eq!(api.send(put(None, 750)).await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(
        api.send(put(Some("wrong-token-0123456789abcdef0123456"), 750))
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
    // Out of range: under 5% (but not 0) or over 15%.
    for bps in [1, 499, 1_501, 10_000] {
        let (status, body) = api.send(put(Some(TOKEN), bps)).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{bps}: {body}");
    }
    // 7.5%, recorded with the fee address.
    let (status, body) = api.send(put(Some(TOKEN), 750)).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["fee_bps"], 750);
    assert_eq!(body["fee_ua"], TESTNET_UA);
    let (bps, actor): (i16, String) = sqlx::query_as(
        "SELECT a.fee_bps, l.actor_kind FROM auctions a JOIN audit_log l ON l.auction_id = a.id \
         WHERE a.code = $1 AND l.action = 'auction.fee_set'",
    )
    .bind(&code)
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!((bps, actor.as_str()), (750, "admin"));
    // Back to no fee.
    let (status, body) = api.send(put(Some(TOKEN), 0)).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert!(
        body.get("fee_bps").is_none() || body["fee_bps"] == 0,
        "{body}"
    );

    // Once open, the terms are fixed.
    sqlx::query("UPDATE auctions SET status = 'open' WHERE code = $1")
        .bind(&code)
        .execute(&db)
        .await
        .unwrap();
    let (status, body) = api.send(put(Some(TOKEN), 1_000)).await;
    assert_eq!(status, StatusCode::CONFLICT, "{body}");
    assert_eq!(body["code"], "not_editable");
}

#[sqlx::test(migrations = "../../migrations")]
async fn admin_pauses_and_resumes_escrow_movements_publicly(db: PgPool) {
    const TOKEN: &str = "test-admin-token-0123456789abcdef0123";
    let state = AppState::new(
        db.clone(),
        Settings {
            invite_codes: vec![INVITE.into()],
            admin_token_sha256: Some({
                use sha2::Digest;
                sha2::Sha256::digest(TOKEN.as_bytes()).into()
            }),
            ..Default::default()
        },
    );
    let api = Api {
        app: routes::router(state.clone()),
        state,
    };
    let pause = |token: Option<&str>, body: Value| {
        let mut req = Request::builder()
            .method(Method::POST)
            .uri("/v1/admin/pause")
            .header(header::CONTENT_TYPE, "application/json");
        if let Some(t) = token {
            req = req.header(header::AUTHORIZATION, format!("Bearer {t}"));
        }
        req.body(Body::from(body.to_string())).unwrap()
    };
    let status = || {
        Request::builder()
            .uri("/v1/status")
            .body(Body::empty())
            .unwrap()
    };

    // Not paused to begin with, and anyone can see that.
    let (code, body) = api.send(status()).await;
    assert_eq!(code, StatusCode::OK);
    assert_eq!(body["escrow_paused"], false);

    // Only the operator can pause, and only with a reason.
    let on = json!({ "paused": true, "reason": "investigating a failed refund" });
    assert_eq!(
        api.send(pause(None, on.clone())).await.0,
        StatusCode::UNAUTHORIZED
    );
    let (code, _) = api
        .send(pause(Some(TOKEN), json!({ "paused": true })))
        .await;
    assert_eq!(code, StatusCode::UNPROCESSABLE_ENTITY);
    let long = "x".repeat(281);
    let (code, _) = api
        .send(pause(
            Some(TOKEN),
            json!({ "paused": true, "reason": long }),
        ))
        .await;
    assert_eq!(code, StatusCode::UNPROCESSABLE_ENTITY);

    let (code, body) = api.send(pause(Some(TOKEN), on)).await;
    assert_eq!(code, StatusCode::OK, "{body}");
    assert_eq!(body["escrow_paused"], true);
    let (_, body) = api.send(status()).await;
    assert_eq!(
        (&body["escrow_paused"], &body["pause_reason"]),
        (&json!(true), &json!("investigating a failed refund"))
    );
    assert!(sealforge_coordinator::pause::is_paused(&db).await.unwrap());

    // Resuming clears it; both changes are in the audit log as the admin's.
    let (code, body) = api
        .send(pause(Some(TOKEN), json!({ "paused": false })))
        .await;
    assert_eq!(code, StatusCode::OK, "{body}");
    assert_eq!(body["escrow_paused"], false);
    let actions: Vec<(String, String)> = sqlx::query_as(
        "SELECT action, actor_kind FROM audit_log WHERE action LIKE 'escrow.%' ORDER BY id",
    )
    .fetch_all(&db)
    .await
    .unwrap();
    assert_eq!(
        actions,
        vec![
            ("escrow.paused".into(), "admin".into()),
            ("escrow.resumed".into(), "admin".into())
        ]
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_coordinator_only_creates_auctions_for_its_own_network(db: PgPool) {
    let state = AppState::new(
        db,
        Settings {
            invite_codes: vec![INVITE.into()],
            data_key: Some("test-data-key".into()),
            network: Some(sealforge_api::types::Network::Testnet),
            ..Default::default()
        },
    );
    let api = Api {
        app: routes::router(state.clone()),
        state,
    };
    let k = key(1);
    api.register(&k).await;
    // Its own network: created.
    api.create_auction(&k).await;
    // Another network, even with an otherwise valid request: refused, so no
    // escrow exists that this coordinator would never scan.
    for network in ["mainnet", "regtest"] {
        let mut input = auction_input();
        input["network"] = json!(network);
        let (status, body) = api
            .signed(&k, Method::POST, "/v1/auctions", Some(input))
            .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
        assert!(
            body.to_string().contains(&format!(
                "runs on testnet; it can't run a {network} auction"
            )),
            "{body}"
        );
    }
}

/// F19: refunds reserve nothing for network fees, so an auction opens only
/// once the organiser's fee buffer is on chain; once it is, the auction can't
/// be cancelled (a cancelled escrow isn't watched, so the buffer would strand).
#[sqlx::test(migrations = "../../migrations")]
async fn an_auction_opens_only_with_its_fee_buffer_and_then_cant_be_cancelled(db: PgPool) {
    let state = AppState::new(
        db.clone(),
        Settings {
            invite_codes: vec![INVITE.into()],
            data_key: Some("test-data-key".into()),
            min_fee_buffer_zat: 1_000_000,
            ..Default::default()
        },
    );
    let api = Api {
        app: routes::router(state.clone()),
        state,
    };
    let k = key(1);
    api.register(&k).await;
    let code = api.create_auction(&k).await.auction.code;
    let path = format!("/v1/auctions/{code}");
    mark_ready_unverified(&db, &code).await;
    mark_escrow_verified(&db, &code).await;
    api.state.set_chain_tip(3_900_000);

    // The requirement is public.
    let (_, status) = api.public("/v1/status").await;
    assert_eq!(status["min_fee_buffer_zat"], 1_000_000);

    // No buffer, then too little: refused, saying how much and with which memo.
    let set_buffer = |zat: i64| {
        let db = db.clone();
        let code = code.clone();
        async move {
            sqlx::query("UPDATE auctions SET fee_buffer_zat = $2 WHERE code = $1")
                .bind(&code)
                .bind(zat)
                .execute(&db)
                .await
                .unwrap();
        }
    };
    let (status, body) = api
        .signed(&k, Method::POST, &format!("{path}/open"), None)
        .await;
    assert_eq!(status, StatusCode::CONFLICT, "{body}");
    assert_eq!(body["code"], "fee_buffer_required");
    assert!(
        body.to_string().contains(&format!("SF1FEE:{code}")),
        "{body}"
    );
    set_buffer(999_999).await;
    let (status, body) = api
        .signed(&k, Method::POST, &format!("{path}/open"), None)
        .await;
    assert_eq!(
        (status, body["code"].as_str()),
        (StatusCode::CONFLICT, Some("fee_buffer_required"))
    );

    // With a buffer on chain, cancelling would strand it: refused.
    let (status, body) = api
        .signed(&k, Method::POST, &format!("{path}/cancel"), None)
        .await;
    assert_eq!(status, StatusCode::CONFLICT, "{body}");
    assert_eq!(body["code"], "fee_buffer_received");

    // Enough: it opens.
    set_buffer(1_000_000).await;
    let (status, body) = api
        .signed(&k, Method::POST, &format!("{path}/open"), None)
        .await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["status"], "open");
}

#[sqlx::test(migrations = "../../migrations")]
async fn admin_endpoints_are_off_without_a_token(db: PgPool) {
    let api = Api::new(db);
    let k = key(1);
    api.register(&k).await;
    let code = api.create_auction(&k).await.auction.code;
    let req = Request::builder()
        .method(Method::PUT)
        .uri(format!("/v1/admin/auctions/{code}/fee"))
        .header(header::CONTENT_TYPE, "application/json")
        .header(
            header::AUTHORIZATION,
            "Bearer anything-at-all-0123456789abcdef",
        )
        .body(Body::from(json!({ "fee_bps": 750 }).to_string()))
        .unwrap();
    assert_eq!(api.send(req).await.0, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = "../../migrations")]
async fn mainnet_auctions_open_only_with_certified_trustees(db: PgPool) {
    let api = Api::new(db.clone());
    let k = key(1);
    api.register(&k).await;
    let code = api.create_auction(&k).await.auction.code;
    let path = format!("/v1/auctions/{code}/open");
    // Stand in for a mainnet auction (creating one needs mainnet addresses).
    sqlx::query("UPDATE auctions SET network = 'mainnet' WHERE code = $1")
        .bind(&code)
        .execute(&db)
        .await
        .unwrap();
    mark_ready(&db, &code).await;
    api.state.set_chain_tip(3_900_000);

    let (status, body) = api.signed(&k, Method::POST, &path, None).await;
    assert_eq!(status, StatusCode::CONFLICT, "{body}");
    assert_eq!(body["code"], "trustees_uncertified");

    // Two of three certified is still not enough.
    let certify = |slots: Vec<i16>| {
        let db = db.clone();
        let code = code.clone();
        async move {
            sqlx::query(
                "UPDATE trustees SET identity_pubkey = decode(lpad(slot::text, 2, '0'), 'hex'), identity_published_at = 'x', \
                 identity_cert = '\\x02' WHERE slot = ANY($2) AND auction_id = \
                 (SELECT id FROM auctions WHERE code = $1)",
            )
            .bind(&code)
            .bind(slots)
            .execute(&db)
            .await
            .unwrap();
        }
    };
    certify(vec![1, 2]).await;
    let (status, body) = api.signed(&k, Method::POST, &path, None).await;
    assert_eq!(body["code"], "trustees_uncertified", "{status} {body}");

    certify(vec![3]).await;
    let (status, body) = api.signed(&k, Method::POST, &path, None).await;
    assert_eq!(status, StatusCode::OK, "{body}");
}

#[sqlx::test(migrations = "../../migrations")]
async fn clients_over_their_budget_get_429_with_retry_after(db: PgPool) {
    use sealforge_coordinator::ratelimit::{limit, Limiter, RateLimits};
    use std::sync::Arc;
    use tower::ServiceExt;

    let state = AppState::new(db, Settings::default());
    state.set_chain_tip(3_900_000);
    let limiter = Arc::new(Limiter::new(&RateLimits {
        reads_per_minute: 8, // a burst of 2
        writes_per_minute: 4,
        client_header: Some(header::HeaderName::from_static("x-forwarded-for")),
    }));
    let app = routes::router(state).layer(axum::middleware::from_fn_with_state(limiter, limit));
    let get = |client: &str| {
        Request::get("/v1/chain")
            .header("x-forwarded-for", client)
            .body(Body::empty())
            .unwrap()
    };

    for _ in 0..2 {
        let res = app.clone().oneshot(get("203.0.113.9")).await.unwrap();
        assert_eq!(res.status(), StatusCode::OK);
    }
    let res = app.clone().oneshot(get("203.0.113.9")).await.unwrap();
    assert_eq!(res.status(), StatusCode::TOO_MANY_REQUESTS);
    let retry: u64 = res.headers()[header::RETRY_AFTER]
        .to_str()
        .unwrap()
        .parse()
        .unwrap();
    assert!((1..=8).contains(&retry), "{retry}");
    // Another visitor, and the web app's own server-side requests, still pass.
    let res = app.clone().oneshot(get("198.51.100.4")).await.unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let internal = Request::get("/v1/chain").body(Body::empty()).unwrap();
    assert_eq!(
        app.clone().oneshot(internal).await.unwrap().status(),
        StatusCode::OK
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn retention_erases_secrets_thirty_days_after_settlement(db: PgPool) {
    use sealforge_coordinator::retention::{run_once, Pass};

    let api = Api::new(db.clone());
    let k = key(1);
    api.register(&k).await;
    let old = api.create_auction(&k).await.auction.code;
    let recent = api.create_auction(&k).await.auction.code;
    // One auction settled 31 days ago, one 10 days ago; both published with
    // an escrow key and two bidders' refund addresses.
    for (code, days) in [(&old, 31), (&recent, 10)] {
        sqlx::query(
            "UPDATE auctions SET status = 'settled', settled_at = now() - make_interval(days => $2), \
             escrow_ufvk_enc = pgp_sym_encrypt('uviewtest1secret', 'k'), escrow_ivk = 'uivktest1public' \
             WHERE code = $1",
        )
        .bind(code)
        .bind(days)
        .execute(&db)
        .await
        .unwrap();
        for i in 0..2u8 {
            sqlx::query(
                "INSERT INTO bids (auction_id, txid, output_index, pool, block_height, block_time, \
                 amount_zat, status, refund_ua_enc, refund_due_zat) \
                 SELECT id, $2, 0, 'ironwood', 100, now(), 1000000, 'valid', \
                 pgp_sym_encrypt('utest1refund', 'k'), 1000000 FROM auctions WHERE code = $1",
            )
            .bind(code)
            .bind(vec![days as u8 + i; 32])
            .execute(&db)
            .await
            .unwrap();
        }
    }
    let old_id: uuid::Uuid = sqlx::query_scalar("SELECT id FROM auctions WHERE code = $1")
        .bind(&old)
        .fetch_one(&db)
        .await
        .unwrap();
    let dir = std::env::temp_dir().join(format!("sf-retention-{old_id}"));
    std::fs::create_dir_all(&dir).unwrap();
    let wallet = dir.join(format!("escrow-{old_id}.sqlite"));
    std::fs::write(&wallet, b"escrow wallet").unwrap();

    let pass = run_once(&db, &dir, 30).await.unwrap();
    // The old auction is erased.
    assert_eq!(
        pass,
        Pass {
            auctions: 1,
            refund_addresses: 2,
            wallet_files: 1
        }
    );
    assert!(!wallet.exists());

    let (ufvk_gone, erased, ivk): (bool, bool, Option<String>) = sqlx::query_as(
        "SELECT escrow_ufvk_enc IS NULL, data_erased_at IS NOT NULL, escrow_ivk FROM auctions WHERE code = $1",
    )
    .bind(&old)
    .fetch_one(&db)
    .await
    .unwrap();
    assert!(ufvk_gone && erased);
    assert_eq!(
        ivk.as_deref(),
        Some("uivktest1public"),
        "the published key stays"
    );
    let (bids, with_address): (i64, i64) = sqlx::query_as(
        "SELECT count(*), count(refund_ua_enc) FROM bids b JOIN auctions a ON a.id = b.auction_id WHERE a.code = $1",
    )
    .bind(&old)
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!(
        (bids, with_address),
        (2, 0),
        "bids stay as evidence, without addresses"
    );
    let detail: serde_json::Value = sqlx::query_scalar(
        "SELECT detail FROM audit_log WHERE action = 'retention.erased' AND auction_id = $1",
    )
    .bind(old_id)
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!(detail["refund_addresses"], 2);
    assert_eq!(detail["escrow_viewing_key"], true);
    assert!(
        !detail.to_string().contains("utest1"),
        "no values in the log"
    );

    // The recent auction keeps its secrets until its own 30 days are up.
    let (ufvk, addresses): (bool, i64) = sqlx::query_as(
        "SELECT a.escrow_ufvk_enc IS NOT NULL, count(b.refund_ua_enc) FROM auctions a \
         JOIN bids b ON b.auction_id = a.id WHERE a.code = $1 GROUP BY a.escrow_ufvk_enc",
    )
    .bind(&recent)
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!((ufvk, addresses), (true, 2));

    // A second pass has nothing left to do.
    assert_eq!(run_once(&db, &dir, 30).await.unwrap(), Pass::default());
    std::fs::remove_dir_all(&dir).ok();
}
