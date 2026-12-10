# Evidence: the third auction on Zcash testnet

**Date:** 2026-12-09. **Chain:** Zcash testnet, read through the public lightwallet server `testnet.zec.rocks`. **Site:** the hosted instance at `https://sealforge.auction` (testnet), auction `YA0SPKW0RA` "Fee check".

Run with `scripts/testnet-demo.sh` from one machine. The organiser, the three trustees **Greg**, **Harry** and **Dmitry**, and three simulated bidders each had their own keystore or wallet. All three trustee keystores on one machine defeat the threshold, which is acceptable only on test networks. The coordinator ran with `SF_MIN_WINDOW_BLOCKS=8` and `SF_REFUND_DELAY_SECS=20,120`, which are allowed on test networks only.

It is the first testnet auction to run with what was added after the first two (October 2026):

- **ZIP 2009 fees.** The escrow's refunds and payout paid 1,000 zatoshis per logical action ([zip2009-fees.md](zip2009-fees.md)).
- **Trustees check what they sign.** Each signing trustee decoded the PCZT, ran the frost-zec checks and sealForge's batch rules, and read every refunded bid from the chain through its own lightwallet server before signing (SECURITY-REVIEW F16, F16b).
- **A signed escrow address.** Each trustee rebuilt the escrow address from its own key share and signed it (F10). Both audits below verify the three signatures.
- **ZIP 2005 escrow keys** (#108).

## The auction

One unit, sealed bids (commit-reveal), uniform price, reserve 50,000 zatoshis, protocol fee off.

| Bidder | Deposit | Hidden price | Reveal | Outcome | Paid | Refund |
|---|---|---|---|---|---|---|
| 0 | 150,000 | 120,000 | yes | won | 120,000 | 40,000 |
| 1 | 100,000 | 90,000 | yes | lost | 0 | 110,000 |
| 2 | 100,000 | 60,000 | **no** | `not_revealed` | 0 | 100,000 |

Amounts in zatoshis. Refunds include the 10,000 reveal payment where the reveal counted. Bidder 2's whole deposit is refunded because the published result doesn't list a bid that was never revealed.

| Step | Result |
|---|---|
| Open | Block 4,718,213. The organiser's 100,000 fee buffer (`SF1FEE:`) arrived at 4,718,216 and was recorded as such, not as a bid |
| Bids | 3 sealed deposits mined at 4,718,217–4,718,229 |
| Close | Bidding closed at 4,718,248 |
| Reveals | 2 reveals (`SF1R:`) mined at 4,718,250, inside the reveal window, which closed at 4,718,264 |
| Result | 2 valid bids. With one unit, the price is the highest revealed price: 120,000. 1 winner, volume 210,000, Merkle root `34f50b15…ad0ecedf` |
| Publish | 12:45 UTC, by the organiser |
| Refunds refused | The first two refund batches (12:47 and 12:48 UTC) were refused by the trustees: see [Found and fixed](#found-and-fixed). They expired unsigned and were rebuilt |
| Refund 1 | 3 notes, 220,000, co-signed by Greg and Harry. Tx `f1d1ae12…6503f6b6`, confirmed at **4,718,566** |
| Refund 2 | 2 notes, 30,000, co-signed by Harry and Dmitry. Tx `d0f719ea…ef4fb632`, confirmed at **4,718,575** |
| Payout | 208,000 to the organiser: the 120,000 proceeds plus the 100,000 buffer, minus 12,000 of escrow fees. Co-signed by Harry and Dmitry. Tx `5d5b5249…03b3b2bf`, confirmed at **4,718,578** |
| Settled | Block 4,718,578, 14:32 UTC |

Escrow: 470,000 in (deposits, reveals, buffer) and 458,000 out (250,000 of refunds plus the 208,000 payout). The other 12,000 went to fees, paid from the organiser's buffer: 4,000, 3,000 and 5,000, exactly 1,000 per logical action. At the old rate of 5,000 per action they would have been 60,000.

## Audits

- **Command line:** `sealforge-audit --published https://sealforge.auction/api/auctions/YA0SPKW0RA/result --endpoint https://testnet.zec.rocks:443` scanned 4,718,213–4,718,264 with only the published viewing key, in 3.7 seconds. It found 6 payments (3 deposits, 2 reveals, the fee buffer). **Match** on price, volume, valid bids, winners, Merkle root and every bid's outcome. Escrow verified: the viewing key receives at the published escrow address, and all three trustees signed it.
- **Browser:** **Rescan the chain in my browser** on `/audit/YA0SPKW0RA`, through `sealforge-lwd.udokaam.dev` (gRPC-web). Result: "Every published figure matches", and "All 3 trustees signed this address".

Both audits note that the trustees have no long-term keys, so nothing ties their signing keys to known people. Long-term keys are required on mainnet (#67), not on testnet.

## Found and fixed

1. **Trustees refused every refund batch.** A rule capped a refund batch at the total the published result lists. A bid that was never revealed isn't listed, yet it is owed its whole deposit, so the first batch (which included bidder 2's 100,000) was over the cap and refused. The check failed closed: nothing was paid wrongly. The cap was removed in the CLI and the browser trustee page. Each note is still checked bid by bid against the chain, the result and the trustee's ledger. The refunds above were signed by trustees running the fix (#144).
2. **The demo's trustees had no lightwallet server**, so they refused refund batches they couldn't check against the chain. `scripts/testnet-demo.sh` now sets one (`LIGHTWALLETD`, default `https://testnet.zec.rocks:443`) (#144).

Publish to settled took 1 hour 47 minutes, almost all of it spent on the first fix. Once the trustees ran it, the two refunds and the payout were broadcast within 5 minutes. Per-wallet end balances weren't recorded for this run.

## Reproduce

```bash
scripts/testnet-demo.sh <plan.conf>   # plan format at the top of the script
```

The plan for this run: one unit, reserve 50,000, sealed, 30 bidding blocks and 16 reveal blocks, a 100,000 fee buffer, and the three bidders in the table above.
