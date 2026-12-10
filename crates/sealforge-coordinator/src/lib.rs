//! sealForge coordinator: REST API, escrow scanner, refund scheduler.
//! See docs/02-TRD.md §2.3 and §2.6.

pub mod auth;
pub mod closer;
pub mod codes;
pub mod config;
pub mod db;
pub mod error;
pub mod lifecycle;
pub mod pause;
pub mod ratelimit;
pub mod refunds;
pub mod retention;
pub mod routes;
pub mod scanner;
pub mod signing;
pub mod validate;

use std::sync::{
    atomic::{AtomicU32, Ordering},
    Arc,
};

use sqlx::PgPool;

/// Shared state for every request.
#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub settings: Arc<Settings>,
    /// Latest known chain height, updated by the scanner. 0 = unknown.
    pub chain_tip: Arc<AtomicU32>,
}

#[derive(Debug, Default)]
pub struct Settings {
    /// Invite codes accepted by `POST /v1/organisers` (the hosted instance is invite-only).
    pub invite_codes: Vec<String>,
    /// Key for pgcrypto-encrypted columns (escrow UFVK). DKG can't complete without it.
    pub data_key: Option<String>,
    /// sealForge's fee for new auctions, in basis points (0: none), and where
    /// it is paid. Recorded on each auction at creation (issue #74).
    pub fee_bps: u16,
    pub fee_ua: Option<String>,
    /// SHA-256 of the admin bearer token (`SF_ADMIN_TOKEN`); `None` turns the
    /// admin endpoints off. Only the digest is kept, and compared, so the
    /// comparison's timing says nothing about the token.
    pub admin_token_sha256: Option<[u8; 32]>,
    /// The chain this coordinator scans (`SF_NETWORK`). Auctions for any
    /// other network are refused: their escrows would never be scanned.
    /// `None` (tests) accepts any network.
    pub network: Option<sealforge_api::types::Network>,
    /// The fee buffer an auction needs before it may open (0: optional).
    pub min_fee_buffer_zat: u64,
    /// How long after close the coordinator publishes a result the organiser
    /// hasn't (`SF_PUBLISH_DEADLINE_HOURS`). `None` means
    /// [`DEFAULT_PUBLISH_DEADLINE`].
    pub publish_deadline: Option<std::time::Duration>,
}

/// The fee buffer a mainnet auction needs before it opens, unless
/// `SF_MIN_FEE_BUFFER_ZAT` says otherwise: 0.05 ZEC, about 5,000 refund notes
/// at ZIP 2009's marginal fee of 1,000 zatoshis (F19).
pub const DEFAULT_MAINNET_FEE_BUFFER_ZAT: u64 = 5_000_000;
/// The lowest `SF_MIN_FEE_BUFFER_ZAT` allowed on mainnet: 0.01 ZEC.
pub const MIN_MAINNET_FEE_BUFFER_ZAT: u64 = 1_000_000;

/// The publication deadline when none is configured: 24 hours after close.
pub const DEFAULT_PUBLISH_DEADLINE: std::time::Duration = std::time::Duration::from_secs(24 * 3600);

impl Settings {
    pub fn publish_deadline(&self) -> std::time::Duration {
        self.publish_deadline.unwrap_or(DEFAULT_PUBLISH_DEADLINE)
    }
}

impl AppState {
    pub fn new(db: PgPool, settings: Settings) -> Self {
        Self {
            db,
            settings: Arc::new(settings),
            chain_tip: Arc::new(AtomicU32::new(0)),
        }
    }

    pub fn chain_tip(&self) -> Option<u32> {
        match self.chain_tip.load(Ordering::Relaxed) {
            0 => None,
            h => Some(h),
        }
    }

    pub fn set_chain_tip(&self, height: u32) {
        self.chain_tip.store(height, Ordering::Relaxed);
    }
}
