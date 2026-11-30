//! Emergency pause for escrow movements.
//!
//! While paused, the coordinator plans, builds and broadcasts no refund or
//! payout (`refunds::run` and the scanner's `process_batches` check before
//! each step). It keeps scanning, confirms transactions already broadcast,
//! and trustees can still review pending batches; nothing signed is sent
//! until the pause is lifted. The switch lives in the database
//! (`coordinator_state`), so it survives restarts, and is set through the
//! admin API (`POST /v1/admin/pause`) or `SF_REFUNDS_PAUSED` at startup. It is
//! public (`GET /v1/status`), so bidders can see why refunds have stopped.

use serde_json::json;
use sqlx::PgPool;

use crate::db;

/// The longest reason kept with a pause (the column's limit).
pub const MAX_REASON_CHARS: usize = 280;

/// Is the escrow pause on?
pub async fn is_paused(db: &PgPool) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar("SELECT escrow_paused FROM coordinator_state")
        .fetch_one(db)
        .await
}

/// The pause's state as shown publicly: on or off, why, and since when.
pub async fn status(
    db: &PgPool,
) -> Result<(bool, Option<String>, chrono::DateTime<chrono::Utc>), sqlx::Error> {
    sqlx::query_as("SELECT escrow_paused, pause_reason, changed_at FROM coordinator_state")
        .fetch_one(db)
        .await
}

/// Turn the pause on or off, with an audit-log entry naming who did it.
/// Returns whether anything changed.
pub async fn set(db: &PgPool, paused: bool, reason: &str, actor: &str) -> anyhow::Result<bool> {
    let reason: String = reason.trim().chars().take(MAX_REASON_CHARS).collect();
    let mut tx = db.begin().await?;
    let changed = sqlx::query(
        "UPDATE coordinator_state SET escrow_paused = $1, pause_reason = $2, changed_at = now() \
         WHERE escrow_paused <> $1",
    )
    .bind(paused)
    .bind((!reason.is_empty()).then_some(&reason))
    .execute(&mut *tx)
    .await?
    .rows_affected()
        == 1;
    if changed {
        db::audit(
            &mut *tx,
            None,
            actor,
            None,
            if paused {
                "escrow.paused"
            } else {
                "escrow.resumed"
            },
            json!({ "reason": reason }),
        )
        .await?;
    }
    tx.commit().await?;
    if changed {
        if paused {
            tracing::warn!(%reason, "escrow movements paused");
        } else {
            tracing::warn!("escrow movements resumed");
        }
    }
    Ok(changed)
}
