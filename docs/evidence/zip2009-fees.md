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

## Still to observe

The first escrow refund paid at the new rate on the hosted testnet instance, after this change is deployed. Its fee should be 1,000 zatoshis per action.
