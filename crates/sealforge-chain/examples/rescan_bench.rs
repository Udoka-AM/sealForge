//! Time an auditor's rescan of a real block range (#63).
//!
//! The browser Audit page and `sealforge-audit` trial-decrypt every Orchard and
//! Ironwood action in an auction's scan range with the escrow's viewing key.
//! Their cost depends on how many actions the chain carries, not on the key, so
//! this times the same scan (`sealforge_scan::EscrowScanner`) with a fresh
//! random escrow key, which finds nothing.
//!
//!   rescan_bench <network: mainnet|testnet> <endpoint> <from> <to>
//!
//! e.g. `rescan_bench mainnet https://zec.rocks:443 3625000 3628500`.

use std::time::Instant;

use rand::rngs::OsRng;
use sealforge_chain::ChainParams;
use sealforge_escrow::{address, dkg, Threshold};
use sealforge_scan::EscrowScanner;
use zcash_client_backend::proto::service::{BlockId, BlockRange};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    anyhow::ensure!(
        args.len() == 5,
        "usage: rescan_bench <mainnet|testnet> <endpoint> <from> <to>"
    );
    let (params, network) = match args[1].as_str() {
        "mainnet" => (
            ChainParams::Mainnet,
            zcash_protocol::consensus::NetworkType::Main,
        ),
        "testnet" => (
            ChainParams::Testnet,
            zcash_protocol::consensus::NetworkType::Test,
        ),
        other => anyhow::bail!("unknown network {other}"),
    };
    let (from, to): (u32, u32) = (args[3].parse()?, args[4].parse()?);

    // A fresh escrow key: the scan's cost doesn't depend on it.
    let (_, pubkeys) = dkg::run_local(Threshold::default(), &mut OsRng)?;
    let (fvk, _) = address::escrow_fvk(&dkg::group_key_bytes(&pubkeys)?, &mut OsRng)?;
    let (_, uivk) = address::escrow_view_keys(&fvk, &address::EncodingParams(network))?;
    let scanner = EscrowScanner::new(params, &uivk).map_err(|e| anyhow::anyhow!(e))?;

    let mut client = sealforge_chain::connect(&args[2]).await?;
    let started = Instant::now();
    let mut stream = client
        .get_block_range(BlockRange {
            start: Some(BlockId {
                height: u64::from(from),
                hash: vec![],
            }),
            end: Some(BlockId {
                height: u64::from(to),
                hash: vec![],
            }),
            pool_types: vec![],
        })
        .await?
        .into_inner();
    let (mut blocks, mut actions, mut hits) = (0u64, 0u64, 0u64);
    let mut decrypting = std::time::Duration::ZERO;
    while let Some(block) = stream.message().await? {
        blocks += 1;
        actions += block
            .vtx
            .iter()
            .map(|tx| (tx.actions.len() + tx.ironwood_actions.len()) as u64)
            .sum::<u64>();
        let t = Instant::now();
        hits += scanner.scan_compact_block(&block).len() as u64;
        decrypting += t.elapsed();
    }
    let total = started.elapsed();
    println!(
        "{} blocks {from}..={to}: {blocks} blocks, {actions} Orchard and Ironwood actions, {hits} hits",
        args[1]
    );
    println!(
        "total {:.2} s (download and decrypt), trial decryption {:.2} s, {:.3} ms per action",
        total.as_secs_f64(),
        decrypting.as_secs_f64(),
        if actions == 0 {
            0.0
        } else {
            decrypting.as_secs_f64() * 1000.0 / actions as f64
        }
    );
    Ok(())
}
