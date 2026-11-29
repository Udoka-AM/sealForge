# Evidence: a full auction on a real (local) Zcash chain

**Date:** 2026-10-15. **Chain:** Zebra 7.0.0-rc.0 regtest with Ironwood (NU6.3) active, Zaino 0.10.2 for lightwallet gRPC (`scripts/regtest.sh`). Everything below used the real binaries: `sealforge-coordinator` (with its scanner, closer and refund planner running) and the `sealforge` CLI, plus a dev wallet that builds real shielded Ironwood transactions.

| Step | What happened | Result |
|---|---|---|
| 1. Coordinator | Started with `SF_NETWORK=regtest`, no dev chain height | The scanner read the real tip (221) from Zaino |
| 2. Organiser | `sealforge init`, `auction new` (3 lots, uniform price, 0.01 ZEC reserve, close at 425) | Draft `JTY3AX0SMC` with 3 trustee invites |
| 3. Trustees | Three keystores: `trustee join`, then `trustee dkg` | Same fingerprint for all three. Escrow `uregtest1x05sx6…` |
| 4. Open | `auction open` | Opened at the real chain height 221 |
| 5. Bids | The dev wallet sent 4 shielded Ironwood payments with `SF1:` memos: 0.5, 0.2, 1.0 and 0.05 ZEC | Mined at heights 222–225 |
| 6. Scanner | The escrow's view-only wallet synced from Zaino, decrypted the memos and recorded the bids | 4 bids, all `valid`, refund addresses encrypted |
| 7. Close | Mined to 436. The closer waited for 10 confirmations past 425 | Closed automatically |
| 8. Publish | `sealforge auction publish` | Price 0.2 ZEC, volume 1.75 ZEC, 3 winners, scan range 221–425 |
| 9. Verify | The 0.5 ZEC bid's receipt was checked on `/verify` (WASM auditor) | Included under the published root, won at 0.2 ZEC, 0.3 ZEC refund as 2 notes |
| 10. Refunds | The refund planner ran after publishing | Auction moved to `refunding` with the refund notes planned |

Published outcomes:

| Bid | Block | Outcome | Paid | Refund |
|---|---|---|---|---|
| 1.0 ZEC | 224 | won | 0.2 | 0.8 |
| 0.5 ZEC | 222 | won | 0.2 | 0.3 |
| 0.2 ZEC | 223 | won | 0.2 | 0 |
| 0.05 ZEC | 225 | lost | 0 | 0.05 |

## Reproduce

```bash
scripts/regtest.sh up <dev-wallet-UA>     # see infra/regtest/README.md
cargo run -p sealforge-chain --features dev-wallet --example regtest_bid -- address dev.sqlite 1
# start the coordinator with SF_NETWORK=regtest SF_ZAINO_URL=http://127.0.0.1:8137,
# then follow docs/QUICKSTART.md with network = "regtest"
cargo run -p sealforge-chain --features dev-wallet --example regtest_bid -- bid dev.sqlite <escrow-ua> - - <CODE> 50000000 1
scripts/regtest.sh mine 1
```

## Refunds and payout on chain (tasks 3.9, 3.11)

The same auction, continued with `sealforge trustee sign` on each trustee's keystore:

| Step | What happened | Result |
|---|---|---|
| 11. Batch | The batcher held due notes until 3 bidders' notes could share a transaction | 1 refund batch: 6 outputs from 3 bidders, 1.15 ZEC |
| 12. Build | The chain worker proposed, created and proved the PCZT (3 escrow spends) | `awaiting_signatures` in about 4 s (release build) |
| 13. Sign | Trustees 3 and 1 committed first and signed; trustee 2 was told it wasn't needed | Coordinator aggregated, checked each signature against `rk`, broadcast |
| 14. Confirm | Mined 1 block | Refund tx `b0cf5894…9e6f` confirmed at **438** |
| 15. Payout | The escrow was swept to the payout UA: 0.59965 ZEC left, minus the 0.0001 ZEC fee | Payout batch 0.59955 ZEC, 2 escrow spends |
| 16. Sign | Trustees 2 and 1 signed this time | Broadcast |
| 17. Settle | Mined 1 block | Payout confirmed at **439**, auction `settled` automatically |

Escrow arithmetic: 1.75 ZEC in, 1.15 ZEC refunded, 0.00035 ZEC refund fee (ZIP-317, 7 logical actions), 0.59955 ZEC payout, 0.0001 ZEC payout fee. Winners paid 0.6 ZEC, so the organiser bore 0.00045 ZEC of fees. There was no refund dust in this run.

Caveat: all four test bids used the dev wallet's single refund address, so this run shows the mechanics, not unlinkability. The browser bid flow uses a fresh refund address per bid, and the linkability harness measures mixing (`docs/evidence/linkability.md`).

## The whole lifecycle from the console (task 3.10)

A second auction, `NKZNE8FM69`, run from the browser console against the same local chain. The coordinator ran with `SF_REFUND_DELAY_SECS=20,90` (regtest only) so refunds didn't wait hours.

| Step | Where | Result |
|---|---|---|
| Load key | `/console`: `organiser.key` loaded as a non-extractable WebCrypto key | Signed requests accepted through the same-origin proxy |
| Create | `/console/new`: 2 lots, uniform price, reserve 0.01 ZEC, 3-hour window | Draft created, close height 631 computed from the tip (439), three one-time invites shown |
| DKG | Three CLI trustees, run **in parallel** | Exposed a deadlock in `dkg/complete` (fixed: DKG writes lock the auction row first). Resumed and completed, same fingerprint everywhere |
| Open | `/console/NKZNE8FM69`: **Open for bids**, then confirm | `open` |
| Fee buffer | Memo `SF1FEE:NKZNE8FM69`, 0.001 ZEC | Recorded as `fee_buffer`, not a bid |
| Bids | 0.30, 0.12, 0.05, 0.02 ZEC at heights 446–449 | 4 valid bids |
| Close | Mined to 644 | Closed automatically |
| Publish | Console: **Publish result**, then confirm | Price 0.12 ZEC, 2 winners. Refunds planned |
| Refund | 6 notes from 3 bidders, 0.25 ZEC. Trustee 2 signed **in the browser** (`/trustee/NKZNE8FM69`, FROST in WebAssembly), trustee 3 with the CLI. Both showed sighash `d9c16125…` | Confirmed at **645** |
| Payout | 0.24045 ZEC = 0.24 proceeds + 0.001 buffer − 0.00055 fees. Trustee 2 in the browser, trustee 1 with the CLI | Confirmed at **646**, auction `settled` |

The console's detail page then showed 6 of 6 notes sent, the refund transaction at block 645 ("2 of 2 signed"), and "Paid 0.24045 ZEC at block 646" with both txids.

Found and fixed along the way:
- The DKG deadlock above, now covered by a concurrent e2e test that fails 5 out of 5 runs without the fix.
- The trustee page paused polling in a hidden tab, so round 2 waited until the tab was visible again. It now polls in the background.
- Dev wallets created before `transparent-inputs` was enabled weren't recognised. They're now matched by their Orchard key.

## Sealed bids (commit-reveal, task 4.6)

Auction `PT6G5C67G7`: 2 lots, uniform price, reserve 0.01 ZEC. Bidding closed at 838 and reveals were accepted until 982. It was created with **Sealed reveal** in the console. Each sealed bid and each reveal memo was built by the **browser bid flow** (receipt v2 kept in IndexedDB), then paid by the dev wallet.

| Bidder | Hidden bid | Deposit (all anyone saw while bidding was open) | Reveal | Outcome | Refund |
|---|---|---|---|---|---|
| 1 | 0.42 | 0.5 | block 842 | won, pays 0.30 | 0.2001 |
| 2 | 0.30 | 0.5 | block 841 | won, pays 0.30 | 0.2001 |
| 3 | 0.12 | 0.2 | block 840 | lost | 0.2001 |
| 4 | 0.25 | 0.5 | none | `not_revealed` | 0.5 |

- **While bidding was open:** the coordinator's records (and anyone with the escrow's viewing key) showed four deposits of 0.5, 0.5, 0.2 and 0.5 ZEC, with no prices. The auction page hid the Bid button once the tip passed 838 and pointed bidders to the reveal.
- **Close:** the closer waited for 982 + 10. It counted the three reveals, computed the uniform price of 0.30 over revealed prices, and folded each counted 0.0001 ZEC reveal into its bidder's refund.
- **Audit:** `sealforge-audit` rescanned 646–982 with the viewing key and found 7 payments (4 deposits, 3 reveals). **Match** on price, volume, winners, Merkle root and every bid's outcome, refunds included.
- **Verify page:** bidder 1's receipt verified in the browser: included under root `315a3f7d…`, won at 0.3 ZEC, refund 0.2001 ZEC as 2 notes. Bidder 4's receipt reports "not in the published result", with the note that unrevealed deposits are refunded in full.
- **Refunds and payout:** two refund batches (0.2003 and 0.9 ZEC) were confirmed at 996 and 1000, and the 0.5993 ZEC payout at 1007. The auction then settled.

While auditing this run, the chain audit first flagged all 3 bid outcomes. The published refunds (deposit + reveal − paid) were correct, but the auditor compared them with the clearing-only refund (price − paid). The published result now carries `reveal_zat` per bid, and both the chain audit and the browser's quick check account for the deposit and reveal. Tests now cover a coordinator that keeps part of a deposit.

## Bounded escrow transactions (issue #41)

**Date:** 2026-11-20. Auction `MAQYJGC8QF` on the same local regtest chain, with the per-transaction note limit lowered to 3 (`SF_MAX_NOTES_PER_TX=3`, test networks only; production uses 100) so a few bids exercise both new paths. Uniform price, 4 lots, reserve 0.01 ZEC. Eight real shielded bids, oldest first: four of 0.02 ZEC (losing), then four of 0.1 ZEC (winning at 0.1).

| Step | What happened | Result |
|---|---|---|
| Refund | Four 0.02 ZEC refunds (0.08 ZEC) would have spent 5 escrow notes | Not built: `the payment would spend 5 escrow notes, over the limit of 3 per transaction`. A `consolidate` batch was planned instead |
| Consolidate | The 3 oldest notes (0.06 ZEC) merged into one at the escrow's internal address, 0.00015 ZEC fee | Signed by two trustees (CLI shows it as a note merge), confirmed at **1058**. The bid count stayed at 8: the merged note arrived as change, not as a bid |
| Refund, again | 4 outputs, 0.08 ZEC, now **2** escrow spends | Confirmed at **1064** |
| Payout 1 | The escrow still held more than 3 notes: the oldest 3 swept, 0.29985 ZEC, `more_after = true` | Confirmed at **1072** |
| Payout 2 | The remaining 2 notes, 0.0995 ZEC | Confirmed at **1081**, auction `settled` automatically |
| Audit | `sealforge-audit` rescanned from Zaino | Every published figure matches; the UIVK receives at the escrow address and all 3 trustee attestations verify (exit 0) |

Escrow arithmetic: 0.48 ZEC in, 0.08 ZEC refunded, 0.39935 ZEC paid out in two sweeps, 0.00065 ZEC in fees across four transactions. No transaction spent more than 3 notes.

## Trustees check every escrow transaction (D1, first part)

**Date:** 2026-11-21. Auction `XH0H1JETHM` on the local regtest chain, the same shape as above (8 bids, 4 lots, a 3-note limit), with both signing trustees running `sealforge trustee sign` in its default mode: before committing and before signing each batch, the CLI rebuilt the escrow's viewing key from its own key share, decoded the PCZT and ran the shared frost-zec checks plus sealForge's batch rules (`sealforge-verify`).

| Batch | What the trustees checked | Result |
|---|---|---|
| Consolidation | 3 escrow spends; no payment leaves the escrow | Both checked and signed; confirmed at **1126** |
| Refund | 2 spends, 4 standard-size notes, 0.08 ZEC, within what the result owes | Both checked and signed; confirmed at **1132** |
| Payout 1 | 3 spends, one output to the payout address, 0.29985 ZEC | Both checked and signed; confirmed at **1140** |
| Payout 2 | 2 spends, one output to the payout address, 0.0995 ZEC | Both checked and signed; confirmed at **1148**, auction `settled` |

No batch was refused and none was signed without its checks (no `REFUSED` or `WARNING` lines in the signing log). The refusals themselves are tested on real PCZTs in `crates/sealforge-verify` (17 shared tamper cases, plus sealForge's rules).

## Refunds tied to bidders on chain (D1, second part)

**Date:** 2026-11-21. Auction `72HSQZ1429` on the local regtest chain (3 bids, 1 lot). Trustees ran `sealforge trustee sign --lightwalletd http://127.0.0.1:8137`.

| Step | What happened | Result |
|---|---|---|
| Honest refund | 3 notes for the two losing bids. Each trustee read both bids from Zaino, decrypted their memos with the escrow viewing key, matched every note to its bid's refund address and split, and recorded the batch in its `refund-ledger.json` | Signed by trustees A and B; confirmed. The ledger's txid (`bf71e189…09d1`, computed from the unsigned PCZT) is the mined txid |
| Duplicate refund | The coordinator, compromised (its database guard against over-refunding switched off), planned the losing bid's 0.01 ZEC note a second time | **Refused by A and B**: "is owed 3000000 zat as notes [2000000, 1000000]; with what you already signed, this batch would pay [1000000, 2000000, 1000000]". C, who signed nothing before, committed, but can't sign alone, and any pair includes A or B |
| Payout | One output to the payout address | Checked and signed |

A redirected refund (a note sent to an address other than its bid's memo) is refused by `sealforge-verify::refunds::tests`, and on chain in the run below.

**Redirected late refund.** Auction `E23XDR8JEB`, same chain and trustee command, run with the F17 fix (late payments) merged in. A 0.01 ZEC payment arrived after the refunds were confirmed, and the coordinator's database was edited to send its refund to a different regtest address before the refund was batched.

| Step | What happened | Result |
|---|---|---|
| Redirected refund | 1 output, 0.01 ZEC, to an address that isn't the one in the payment's memo | **Refused by all three trustees**, class `payment`: "the transaction's refund outputs aren't the claimed notes, each to its bid's refund address" |
| Honest refund | The real refund address restored; the bad batch discarded | Signed by A and B, confirmed. Each ledger now holds the auction's refund batches |
| Expired batches | Two refund batches for the same note expired before broadcast during the run (see below) | Trustees signed the replacement: a ledger entry that never reached the chain stops counting after its expiry height |
| Payout | 0.1996 ZEC, the proceeds net of fees, only after the late refund confirmed | Confirmed; auction `settled` |

The run found two bugs in this change, both fixed and covered by tests: the ledger was written with the create-only key writer, so a trustee couldn't record a second refund batch for an auction (now replaced atomically: `Keystore::replace`); and Zaino answers a lookup of an expired, never-mined transaction with RPC error -5 rather than gRPC `NotFound`, which the earlier-refunds check treated as a failure, so one expired batch blocked every later refund (`sealforge-chain::is_missing_transaction`). It also showed that the coordinator retries broadcasting an expired signed batch forever and fails each scan meanwhile (D3, tracked separately).

## Signers check each other's round 2 inputs (stream 2c)

**Date:** 2026-11-21. Auction `KBANH7TJZ2` on the local regtest chain (2 bids, 1 lot). One trustee signed in the browser, the others with the CLI.

| Step | What happened | Result |
|---|---|---|
| Refund | Trustees A and B on the CLI. Each posted its signed round 2 inputs statement; the first waited ("waiting for your co-signer") until the second had too | Both statements matched; signed, confirmed |
| Payout | Trustee A in the browser (identity and key share loaded into the trustee page), trustee B on the CLI | The browser checked the transaction, committed, and posted its statement (WebCrypto Ed25519). B's CLI verified it under A's key from the public page, found the same digest (`593c630d…`), and signed. The browser then verified B's statement and signed |
| Settlement | | Payout of 0.19975 ZEC confirmed; auction `settled`. No browser console errors |

The refusal paths (a swapped commitment, and a forged statement) are covered by `dkg_e2e`.

## Trustees vouched for by long-term keys (stream 4)

**Date:** 2026-11-21. Auction `9YFHDJZSDT` on the local regtest chain, opened.

| Step | What happened | Result |
|---|---|---|
| Identities | Trustee A ran `sealforge trustee identity --published-at https://example.org/alice`, B used `@bob_trustee`, C made none | `trustee join` certified A and B automatically; C was told it has no long-term key |
| Auction page | Escrow card, "Trustee keys" | All three signatures verify. A and B show "Vouched for by" their long-term keys (A's matches the key its CLI printed) and where they're published; C shows "No long-term key: nothing ties this key to a known person" |
| Tampering | B's published place edited in the coordinator database to `https://attacker.example` | The page says "slot 2's long-term key certificate doesn't verify. Don't send funds to this address", and the bid button is gone. No console errors |

## Late payments are refunded before the payout (F17)

**Date:** 2026-11-21. Auction `E23XDR8JEB` on the local regtest chain (3 bids of 0.03, 0.05 and 0.2 ZEC, 1 lot, refund delays shortened to 60 s). The bug was found in the run before (`72HSQZ1429`), where a late payment was swept into the organiser's payout.

| Step | What happened | Result |
|---|---|---|
| Refunds | The two losing bids refunded (0.08 ZEC) | Confirmed; the payout batch was planned straight after |
| Late payment | 0.01 ZEC sent to the escrow while the payout was planned but not yet built | Detected as late, refund due in full. The payout logged `payout waits` and wasn't built |
| First fix, not enough | With only "no refund planned yet" holding the payout, it was built once the late refund was planned but still waiting out its delay: **0.2097 ZEC, the late payment included** | Not signed; this run is why the fix also counts planned refunds that aren't confirmed |
| Second gap | With the wider hold, the waiting payout was always picked first and returned early, so the late refund was never built | Fixed: refund batches are built before a waiting payout |
| Late refund | Built while the payout waited | Confirmed |
| Payout | 1 output, **0.1996 ZEC** (the proceeds net of fees) | Confirmed; auction `settled` |

Escrow arithmetic: 0.29 ZEC in, 0.09 ZEC refunded (including the late payment), 0.1996 ZEC paid out, the rest in fees.

## Expired batches are rebuilt (D3)

**Date:** 2026-11-21. Auction `2G3R0JTC7P` on the local regtest chain (2 bids, 1 lot).

| Step | What happened | Result |
|---|---|---|
| Refund batch | 2 outputs, 0.03 ZEC. One trustee committed, the second never did | Left in `awaiting_signatures` |
| Expiry | Blocks mined past the PCZT's expiry height (1838) | Batch marked `expired`, audit event `batch.expired` with `replaced_by`; a new refund batch for the same notes was built |
| Replacement | Signed by two trustees | Confirmed |
| Payout | 0.19975 ZEC | Confirmed; auction `settled`. `/readyz` stayed 200 with the expired batch on record |

Before this fix, the run for the late-payment check (auction `E23XDR8JEB`) showed the failure: a signed batch that expired before broadcast was retried forever, the node rejected it each time, and every escrow scan for the auction failed.

## Refunds signed in the browser, checked against the chain (#54)

**Date:** 2026-11-21. Auction `G2ME977STY` on the local regtest chain (3 bids of 0.03, 0.05 and 0.2 ZEC, 1 lot). Trustee A signed in the browser trustee page, trustee B with `sealforge trustee sign --lightwalletd`. The page's lightwallet server was the regtest Zaino behind Envoy (gRPC-web).

| Step | What happened | Result |
|---|---|---|
| No server chosen | Refund batch waiting; the page had only the operator's suggested server prefilled | "Refund batches are checked against the chain. Set a lightwallet server you trust above"; nothing signed |
| Redirected refund | The 0.03 ZEC bid's refund address edited in the coordinator's database before the batch was built | **Browser refused**, class `payment`: "the transaction's refund outputs aren't the claimed notes, each to its bid's refund address". The CLI refused the same batch with the same class |
| Honest refund | Address restored, batch rebuilt | The browser decoded it (3 refunds to each bid's own address, change back to the escrow), committed, stated its round 2 inputs and signed; B signed with the CLI. Confirmed. The browser's IndexedDB ledger holds the batch, its txid equal to the mined txid (`a88b7a65…`) |
| Duplicate note | The coordinator, with its database guard off, planned a 0.01 ZEC note for the same bid again | **Browser refused** from its ledger: "is owed 3000000 zat as notes [2000000, 1000000]; with what you already signed, this batch would pay [1000000, 2000000, 1000000]" |

## Protocol fee (#74)

**Date:** 2026-11-22. Auction `KQRK67H8PH` on the local regtest chain (3 bids of 0.03, 0.05 and 0.2 ZEC, 1 lot), coordinator started with `SF_FEE_BPS=250` and `SF_FEE_UA` set to a regtest address. (The drill ran before rates were limited to 0 or 5–15%; 2.5% is no longer an allowed rate, and the checks are the same at any rate.)

| Step | What happened | Result |
|---|---|---|
| Create | The auction recorded `fee_bps = 250` and the fee address; both show on the auction page and in `/v1/auctions/{code}` | ✓ |
| Publish | Proceeds 0.2 ZEC, `fee_zat = 500000` (2.5%) in the published result | `sealforge-audit` recomputed `fee_zat` from the chain: match, exit 0 |
| Refunds | 3 notes, 0.08 ZEC to the two losing bids | Confirmed |
| Payout, first build | 2 payments (0.005 ZEC fee, 0.19465 ZEC to the organiser) plus the zero-value change note the wallet adds when change is exactly zero: 3 actions. The trustee check refused it as padding | Fixed: one zero-value change note to the escrow's own address, read with its internal incoming key, is allowed. Regression test `crates/sealforge-verify/tests/zero_change.rs` uses this payout |
| Tamper: rate | The published rate changed to 300 bps after the payout was built | `REFUSED (payment)`: neither output is the 600000 zat fee the result now implies. Nothing signed |
| Tamper: address | The fee address changed to another address after the payout was built | `REFUSED (payment)`. Nothing signed |
| Payout | Signed by trustees A and B (both with `--lightwalletd`) | Confirmed in `0750d9ae…`; auction `settled`. Each signing trustee's ledger records `fee_zat: 500000` against that transaction, so a second payout paying the fee again is refused (`fee_signed_before`, unit-tested in `sealforge-verify`) |

Escrow arithmetic: 0.28 ZEC in, 0.08 ZEC refunded, 0.005 ZEC fee, 0.19465 ZEC to the organiser, the rest in network fees.

## librustzcash final releases (2026-11-27)

After moving from the pre-release pins to `zcash_primitives` 0.31.1, `zcash_client_backend` 0.25.0, `zcash_client_sqlite` 0.23.0, `zcash_keys` 0.17.0, `zcash_protocol` 0.11.0 and `pczt` 0.10.0, on a fresh chain (Zebra 7.0.0-rc.0 regtest, Ironwood active, Zaino 0.10.2), release builds:

| Step | What happened | Result |
|---|---|---|
| 1. Escrow | `sealforge escrow local-dkg --network regtest` | 2-of-3 FROST escrow |
| 2. Deposits | The dev wallet paid the escrow 0.5 and 0.3 ZEC with memos | Mined at 111 and 112 |
| 3. Scan | `scan_escrow` created the view-only escrow wallet (birthday 100) and synced | Both payments and memos found, 0.8 ZEC |
| 4. Spend | `escrow_spend`: 0.7 ZEC to the dev wallet, signed by trustees 1 and 3 | PCZT built and proved in 2.8 s, 2 FROST signatures, broadcast |
| 5. Confirm | Mined 1 block | Tx `ec32bd28…fa8b` confirmed at **114**: version 6, expiry height 154 (the 40-block pre-NU7 default) |

Wallet files from the pre-releases open without new migrations: 0.23.0 has the same migration set as 0.23.0-pre.2.

## ZIP 2005 escrow keys (2026-11-30)

After #108 (escrow keys from an `sk`, as ZIP 2005 requires), on a fresh chain (Zebra 7.0.0-rc.0 regtest, Ironwood active, Zaino 0.10.2), release builds:

| Step | What happened | Result |
|---|---|---|
| 1. Escrow | `sealforge escrow local-dkg --network regtest`: a dealer draws `sk`, and `nk`, `qk` and `rivk` are derived from it | 2-of-3 FROST escrow; `escrow.sk` written next to the shares |
| 2. Key check | An independent Python implementation (`hashlib` BLAKE2b, the `blake3` reference binding) recomputed `nk` and `rivk` from `escrow.sk` and `ak` | Both equal the bytes in `escrow.fvk` |
| 3. Deposits | The dev wallet paid the escrow 0.5 and 0.3 ZEC with memos | Mined at 102 and 103 |
| 4. Scan | `scan_escrow` created the view-only escrow wallet from the UFVK (birthday 100) and synced | Both payments and memos found, 0.8 ZEC |
| 5. Spend | `escrow_spend`: 0.7 ZEC to the dev wallet, signed by trustees 1 and 3 | PCZT built and proved in 1.6 s, 2 FROST signatures, broadcast |
| 6. Confirm | Mined 1 block | Tx `c3aaf98a…1bbf` confirmed at **104**: version 6, expiry height 144 |

An escrow whose `rivk` comes from `qk` receives, scans and spends exactly as before: only the derivation of its viewing key changed. Key generation with the trustees (contributions in round 2, the coordinator's agreement check) is covered by `dkg_e2e` against a real coordinator and Postgres.
