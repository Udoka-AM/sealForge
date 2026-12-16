//! Count the fees of fully shielded transactions mined in a block range (#66).
//!
//! ZIP 2009 lowers ZIP 317's marginal fee from 5,000 to 1,000 zatoshis per
//! logical action. Before escrow transactions pay the lower fee, this shows that
//! the network relays and mines transactions that pay it: it fetches every
//! transaction in the range with no transparent part and tallies the fee each
//! one paid (its shielded value balances). Transactions with transparent inputs
//! are skipped: their fee needs the spent outputs' values. So are v7 coinbase
//! transactions (NU8), which collect fees rather than pay them.
//!
//!   fee_census <network: mainnet|testnet> <endpoint> <from> <to>

use std::collections::BTreeMap;

use sealforge_chain::ChainParams;
use zcash_client_backend::proto::service::{BlockId, BlockRange, TxFilter};
use zcash_primitives::transaction::Transaction;
use zcash_protocol::consensus::{BlockHeight, BranchId};
use zcash_protocol::value::{BalanceError, Zatoshis};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    anyhow::ensure!(
        args.len() == 5,
        "usage: fee_census <mainnet|testnet> <endpoint> <from> <to>"
    );
    let params = match args[1].as_str() {
        "mainnet" => ChainParams::Mainnet,
        "testnet" => ChainParams::Testnet,
        other => anyhow::bail!("unknown network {other}"),
    };
    let (from, to): (u32, u32) = (args[3].parse()?, args[4].parse()?);
    let mut client = sealforge_chain::connect(&args[2]).await?;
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
    let mut txs = vec![];
    while let Some(block) = stream.message().await? {
        for tx in block.vtx {
            txs.push((block.height as u32, tx.txid));
        }
    }

    // fee -> (transactions, the largest action count seen at that fee)
    let mut fees: BTreeMap<u64, (u64, usize)> = BTreeMap::new();
    let (mut shielded, mut skipped) = (0u64, 0u64);
    for (height, txid) in &txs {
        let raw = client
            .get_transaction(TxFilter {
                block: None,
                index: 0,
                hash: txid.clone(),
            })
            .await?
            .into_inner();
        let branch = BranchId::for_height(&params, BlockHeight::from_u32(*height));
        let tx = Transaction::read(&raw.data[..], branch)?;
        if tx.transparent_bundle().is_some() {
            skipped += 1;
            continue;
        }
        // No fee: a v7 coinbase transaction, which collects fees (NU8).
        let Some(fee) = tx
            .fee_paid(|_| Ok::<Option<Zatoshis>, BalanceError>(None))
            .map_err(|e| anyhow::anyhow!("{e:?}"))?
        else {
            skipped += 1;
            continue;
        };
        let actions = tx.orchard_bundle().map_or(0, |b| b.actions().len())
            + tx.ironwood_bundle().map_or(0, |b| b.actions().len())
            + tx.sapling_bundle().map_or(0, |b| {
                b.shielded_spends().len().max(b.shielded_outputs().len())
            });
        let entry = fees.entry(u64::from(fee)).or_default();
        entry.0 += 1;
        entry.1 = entry.1.max(actions);
        shielded += 1;
    }
    println!(
        "{} blocks {from}..={to}: {} transactions, {shielded} fully shielded, {skipped} with a transparent part or none to pay (skipped)",
        args[1],
        txs.len()
    );
    println!("fee (zat)  transactions  most actions");
    for (fee, (n, actions)) in fees {
        println!("{fee:>9}  {n:>12}  {actions:>12}");
    }
    Ok(())
}
