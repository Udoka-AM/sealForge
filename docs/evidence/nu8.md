# NU8 on testnet

NU8 activated on testnet at block 4,726,000 on 2026-12-11. It activates on mainnet at block 3,685,000. Its consensus branch ID is `0x42E13092`. librustzcash still builds version 6 transactions under NU8; only the branch ID they commit to changes.

## Before the upgrade: refused

With `zcash_protocol` 0.11.0 (main at `0c44c83`), a transaction built for a height past activation carries NU7's branch ID. On 2026-12-16 the test wallet (`dev_wallet`, built from `0c44c83`) sent 10,000 zatoshis to its own address on testnet through `testnet.zec.rocks`. The node refused it:

```
broadcast failed (-25): failed to validate tx: WtxId("private"), error: transaction did not pass consensus validation: transaction uses an incorrect consensus branch id
```

Nothing was spent. The escrow wallet, the browser wallet and the CLI build their transactions with the same libraries, so from 2026-12-11 every refund, payout, consolidation and browser bid on testnet was refused the same way. No testnet auction tried to settle in that time: the coordinator's log shows no broadcast attempts after 2026-12-10.

## After the upgrade

Built from `cf624b6` (librustzcash `main` at `3479db4`), the same wallet sent the same payment to itself on 2026-12-16. The node accepted it and it was mined:

- txid `b7454e19f77ed3c9fd7db9e53c916ed7ee439233838cf83bccffd6cef8b39cee`, block 4,750,130, two actions, fee 2,000 zatoshis (ZIP 2009's rate).

The first, refused transaction had locked the wallet's notes until its expiry height (4,750,125); the wallet released them at that height, as it does for any transaction that is never mined.

## A full auction under NU8

**Date:** 2026-12-16. **Site:** the hosted instance at `https://sealforge.auction` (testnet), running `53a9d69` (#153), auction `99GY0SKBWY` "NU8 check". **Chain:** Zcash testnet through `testnet.zec.rocks`.

Run with `scripts/testnet-demo.sh` from one machine, as the third auction was ([testnet-fee-check.md](testnet-fee-check.md)): an organiser, the trustees **Greg**, **Harry** and **Dmitry**, and three simulated bidders, each with its own keystore or wallet, all built from `53a9d69`. All three trustee keystores on one machine defeat the threshold, which is acceptable only on test networks. The coordinator ran with `SF_MIN_WINDOW_BLOCKS=8` and `SF_REFUND_DELAY_SECS=20,120` (test networks only).

One unit, sealed bids, uniform price, reserve 50,000 zatoshis, protocol fee off.

| Bidder | Deposit | Hidden price | Reveal | Outcome | Paid | Refund |
|---|---|---|---|---|---|---|
| 0 | 150,000 | 120,000 | yes | won | 120,000 | 40,000 |
| 1 | 100,000 | 90,000 | yes | lost | 0 | 110,000 |
| 2 | 100,000 | 60,000 | **no** | `not_revealed` | 0 | 100,000 |

Amounts in zatoshis. Refunds include the 10,000 reveal payment where the reveal counted.

| Step | Result |
|---|---|
| Create, DKG, open | Key generation through the coordinator relay; open at block 4,750,224. Each trustee signed the escrow address |
| Fee buffer | 100,000 (`SF1FEE:`) at 4,750,226, recorded as the buffer, not as a bid |
| Bids | 3 sealed deposits at 4,750,226, 4,750,231 and 4,750,244 |
| Reveals | 2 reveals (`SF1R:`) at 4,750,263, inside the reveal window (4,750,260 to 4,750,276) |
| Result | 2 valid bids, price 120,000, 1 winner, volume 210,000, Merkle root `b5503f4e…69c853ac`. Published 05:07 UTC |
| Refunds | One batch of 5 notes, 250,000. Each signing trustee decoded the PCZT, ran the frost-zec checks and the batch rules, and read every refunded bid from the chain before signing. Co-signed by Harry and Dmitry. Txid `82a781b7…6b03b7a3`, confirmed at **4,750,296**. 6 actions, fee 6,000 |
| Payout | 210,000 to the organiser: the 120,000 proceeds plus the 100,000 buffer, minus 10,000 of escrow fees. Co-signed by Harry and Dmitry. Txid `dd826aab…e03c727b`, confirmed at **4,750,298**. 4 actions, fee 4,000 |
| Settled | Block 4,750,298, 05:15 UTC, eight minutes after publishing. No batch was refused |

Escrow: 470,000 in (deposits, reveals, buffer) and 460,000 out. The 10,000 of fees are exactly ZIP 2009's 1,000 per logical action (`fee_census` over blocks 4,750,296 to 4,750,298).

Full txids: refund `82a781b715adb0de85d7573e987d1931dcb6fcead6d03ece0d0a920b6b03b7a3`, payout `dd826aab740df9c39c078d99abb7292e92d7f6b502d4db435766d09de03c727b`.

### Audits

- **Command line:** `sealforge-audit --published https://sealforge.auction/api/auctions/99GY0SKBWY/result --endpoint https://testnet.zec.rocks:443` scanned 4,750,224 to 4,750,276 in 4.0 seconds and found 6 payments. **Match** on price, volume, valid bids, winners, Merkle root and every bid's outcome. Escrow verified: the viewing key receives at the published address, and all three trustees signed it.
- **Browser:** **Rescan the chain in my browser** on `/audit/99GY0SKBWY`, through `sealforge-lwd.udokaam.dev`, with the scanner module rebuilt for NU8. "Found 6 payment(s) to the escrow", "Every published figure matches", and "All 3 trustees signed this address".

Both note that the trustees have no long-term keys; those are required on mainnet (#67), not on testnet.

### Version 7 transactions on the chain

Testnet already carries version 7 (ZIP 248) transactions: blocks 4,750,296 to 4,750,298 include a v7 coinbase transaction. The upgraded libraries read it: `fee_census` parsed every transaction in those blocks, and the coordinator's scanner went through them to confirm the refund and the payout. `fee_census` now skips such transactions, because a v7 coinbase collects fees rather than paying them, so it has no fee to tally.

## Still to check

- The browser Audit rescan on mainnet past block 3,685,000, after mainnet activates.
