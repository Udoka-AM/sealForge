# ZIP 2009 fees on Mainnet and Testnet (#66)

ZIP 2009 lowers ZIP 317's marginal fee from 5,000 to 1,000 zatoshis per logical action from block 3,590,000 on Mainnet and 4,465,026 (NU7) on Testnet. A two-action transaction then pays 2,000 zatoshis instead of 10,000. Since this change, escrow transactions and browser bids pay the lower rate past those heights.

The ZIP requires nodes to relay the new fee before wallets use it. Before switching, we checked that both networks already mine transactions paying it.

## Method

`cargo run --release -p sealforge-chain --example fee_census -- <network> <endpoint> <from> <to>` fetches every transaction in the range from a public lightwallet server. For each transaction with no transparent part, it records the fee paid (the sum of its shielded value balances). Transactions with a transparent part are skipped, because their fee needs the values of the spent outputs. Run on 2026-12-08.

## Results

**Mainnet**, blocks 3,652,000 to 3,652,400 (`zec.rocks`): 400 transactions, of which 138 were fully shielded.

| Fee (zat) | Transactions | Largest action count | Rate |
|---|---|---|---|
| 2,000 | 47 | 2 | ZIP 2009 |
| 3,000 / 4,000 / 6,000 / 7,000 / 8,000 | 4 / 7 / 1 / 1 / 2 | 3 / 4 / 6 / 7 / 8 | ZIP 2009 |
| 10,000 | 52 | 2 | the old rate |
| 15,000 / 20,000 / 25,000 | 12 / 6 / 3 | 3 / 4 / 5 | the old rate |
| 26,000 / 35,000 / 105,000 | 1 / 1 / 1 | 26 / 7 / 21 | other |

**Testnet**, blocks 4,700,000 to 4,701,500 (`testnet.zec.rocks`): 1,291 transactions, of which 111 were fully shielded. Six paid 2,000 zatoshis for two actions; the rest paid the old rate.

Both networks relay and mine transactions at ZIP 2009's rate. Many wallets still pay the old one, which remains valid because a higher fee is always accepted.

## What sealForge does

- `sealforge_core::zip317` sets the marginal fee from the transaction's target height: 1,000 from the reduction height, otherwise 5,000. Regtest keeps 5,000.
- The coordinator's escrow wallet (`sealforge-chain::spend`) builds refunds, payouts and consolidations with that rate. The target height is the block after the wallet's chain tip, the same height `propose_transfer` uses.
- The browser wallet (`sealforge-wallet::pay`) builds bids the same way.
- Trustees (frost-zec v0.2.2 in `sealforge-verify`) bound the fee by ZIP 2009's rate for any transaction that can still be mined after the reduction height. Until 1 February 2027 they also accept the old rate, with a warning; after that date they refuse it.

## Escrow transactions on the hosted testnet instance

A sealed auction (`YA0SPKW0RA`; full record in [testnet-fee-check.md](testnet-fee-check.md)) run end to end with `scripts/testnet-demo.sh` on 2026-12-09, after the change was deployed: one item, three bids (deposits of 150,000, 100,000 and 100,000 zatoshis), two revealed and one never revealed, published with a clearing price of 120,000. Each escrow transaction was read back from `testnet.zec.rocks`, and the fee is its shielded value balance. `fee_census -- testnet https://testnet.zec.rocks:443 4718566 4718578` gives the same three fees.

| Escrow transaction | Block | Ironwood actions | Fee paid (zat) | Old rate |
|---|---|---|---|---|
| Refund: 3 notes, 220,000 zat (including the unrevealed bid's whole deposit) | 4,718,566 | 4 | **4,000** | 20,000 |
| Refund: 2 notes, 30,000 zat | 4,718,575 | 3 | **3,000** | 15,000 |
| Payout: 1 output, 208,000 zat (the 120,000 price plus what was left of the fee buffer) | 4,718,578 | 5 | **5,000** | 25,000 |

Every escrow transaction paid exactly 1,000 zatoshis per logical action, was relayed, and was mined within a few blocks. The auction settled at block 4,718,578. The trustees' checks accepted each fee without a warning.

The run also found a bug: the trustees refused the first refund batch because a check capped refunds at the total the published result lists, which leaves out a bid that was never revealed. The check failed closed, so nothing was paid wrongly. The fix and its record are in the pull request "Trustees: refund unrevealed bids in full instead of refusing the batch". The batches above were signed with that fix.
