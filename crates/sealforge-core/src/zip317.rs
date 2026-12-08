//! The ZIP 317 marginal fee per logical action, by block height.
//!
//! ZIP 2009 lowers it from 5,000 to 1,000 zatoshis from `FEE_REDUCTION_HEIGHT`:
//! block 3,590,000 on Mainnet and 4,465,026 (NU7's activation) on Testnet. For a
//! wallet the height that decides is the one the transaction is expected to be
//! mined in, its target height. The coordinator builds escrow transactions and
//! the browser wallet builds bids with this rate. Trustees bound the fee by the
//! same heights, read from the transaction's expiry (`sealforge-verify`, after
//! frost-zec 0.2.2), so a transaction built here is never refused (#66).
//!
//! librustzcash's standard fee rule adopts ZIP 2009 in its next release
//! (librustzcash#3283); this module can go once that release is in use.
//!
//! Regtest has no reduction height here: transactions there pay the old rate,
//! which every node accepts.

/// ZIP 317's marginal fee before ZIP 2009, in zatoshis per logical action.
pub const MARGINAL_FEE_BEFORE: u64 = 5_000;

/// ZIP 317's marginal fee from ZIP 2009's reduction height.
pub const MARGINAL_FEE_REDUCED: u64 = 1_000;

/// ZIP 2009's `FEE_REDUCTION_HEIGHT` on Mainnet.
pub const FEE_REDUCTION_HEIGHT_MAINNET: u32 = 3_590_000;

/// ZIP 2009's `FEE_REDUCTION_HEIGHT` on Testnet (NU7's activation height there).
pub const FEE_REDUCTION_HEIGHT_TESTNET: u32 = 4_465_026;

/// ZIP 317's grace actions: a transaction pays for at least two.
pub const GRACE_ACTIONS: usize = 2;

/// The marginal fee for a transaction targeting `target_height`, on a network
/// whose reduction height is `reduction_height` (`None` on regtest).
pub fn marginal_fee(reduction_height: Option<u32>, target_height: u32) -> u64 {
    match reduction_height {
        Some(h) if target_height >= h => MARGINAL_FEE_REDUCED,
        _ => MARGINAL_FEE_BEFORE,
    }
}

/// The reduction height for a network named as in `zcash_protocol`'s
/// `NetworkType` (`"main"`, `"test"`, `"regtest"`).
pub fn reduction_height(network: &str) -> Option<u32> {
    match network {
        "main" => Some(FEE_REDUCTION_HEIGHT_MAINNET),
        "test" => Some(FEE_REDUCTION_HEIGHT_TESTNET),
        _ => None,
    }
}

/// The conventional fee for `actions` logical actions at `marginal_fee`.
pub fn conventional_fee(marginal_fee: u64, actions: usize) -> u64 {
    marginal_fee * actions.max(GRACE_ACTIONS) as u64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mainnet_switches_at_3_590_000() {
        let main = Some(FEE_REDUCTION_HEIGHT_MAINNET);
        assert_eq!(marginal_fee(main, 3_589_999), 5_000);
        assert_eq!(marginal_fee(main, 3_590_000), 1_000);
        assert_eq!(marginal_fee(main, 3_700_000), 1_000);
    }

    #[test]
    fn testnet_switches_at_nu7() {
        let test = Some(FEE_REDUCTION_HEIGHT_TESTNET);
        assert_eq!(marginal_fee(test, 4_465_025), 5_000);
        assert_eq!(marginal_fee(test, 4_465_026), 1_000);
    }

    #[test]
    fn regtest_keeps_the_old_rate() {
        assert_eq!(marginal_fee(None, u32::MAX), 5_000);
    }

    #[test]
    fn two_grace_actions() {
        assert_eq!(conventional_fee(1_000, 0), 2_000);
        assert_eq!(conventional_fee(1_000, 1), 2_000);
        assert_eq!(conventional_fee(1_000, 7), 7_000);
        assert_eq!(conventional_fee(5_000, 2), 10_000);
    }
}
