# Changelog

All notable changes to sealForge are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org). Security fixes are also listed in [docs/SECURITY-REVIEW.md](docs/SECURITY-REVIEW.md).

## [Unreleased]

### Added

- Evidence for the fourth testnet auction, `99GY0SKBWY`, the first under NU8 (`docs/evidence/nu8.md`): three sealed bids, one never revealed; refunds and payout co-signed after the trustee checks and mined at ZIP 2009's rate; the CLI and browser audits match. `docs/VERSIONS.md` marks the librustzcash pin verified against NU8 testnet. `fee_census` skips version 7 coinbase transactions, which have no fee to tally.
- Gallery storefront redesign at `/gallery` (collection content in `apps/web/src/content/gallery-collection.ts`, operations in `docs/GALLERY-OPERATIONS.md`).
- Gallery photographs replace the placeholder works, priced in ZEC. Orders are emailed to the seller (`POST /api/gallery/orders`, Resend) with the amount and payment memo to look for; the page no longer claims on-chain verification, and the unused payment-verifier route is removed.
- Gallery redesign: a dark room with scroll, reveal and hover motion (off under reduced motion). Each work opens with a short description, and prices show ZEC with an indicative USD conversion fetched on the server and cached for ten minutes (ZEC alone if the rate is unavailable). The seller contact is now business@sealforge.auction instead of a Signal username. Gallery styles moved out of `globals.css` into `components/gallery/gallery.css`.
- Access-gated partner previews: private, bilingual pages for partners, shown only to holders of a personal access key (`/access`, `docs/PREVIEWS.md`). The repository holds only the engine. Each preview's content is a bundle mounted read-only into the web container (`SF_PRIVATE_DIR`, `SF_PREVIEW_SECRET`, `SF_PREVIEW_KEYS`), and the feature is off without them. Sessions are signed cookies checked on every request; every preview path is a 404 without one. Large image sets hang as a salon wall (drifting columns, works that swing onto their nails, a cursor light, tilting frames) with a catalogue index view.
- Mainnet gate #63: the browser Audit page's rescan, timed on real mainnet blocks: 1.8 s for one day (3,456 blocks) and 11.6 s for 13,001 blocks, against a 60 s target (`docs/evidence/perf.md`).
- Off-site backups, pulled (Mainnet gate #62): `scripts/offsite-pull.sh` copies the server's age-encrypted backups to another machine every day over a read-only `rrsync` key, refuses unencrypted files, keeps 90 days and warns when the newest dump is over 36 hours old; a launchd job runs it on macOS (`infra/launchd/offsite-pull.plist`). The restore drill from that copy is still to run.
- Evidence for the third testnet auction, `YA0SPKW0RA` (`docs/evidence/testnet-fee-check.md`): three sealed bids, one never revealed; every signing trustee checked each transaction and refund against the chain; the escrow address signed by all three trustees; escrow fees at ZIP 2009's rate; the CLI and browser audits match. The docs that listed two testnet auctions now list three, and trustee checks and signed escrow addresses are marked `Testnet`.
- Trustee onboarding kit (`docs/TRUSTEES.md`): what a trustee does and doesn't, the time it takes at each stage, security practices, the testnet rehearsal before a mainnet auction, and an invitation template (Mainnet gate #56).

### Changed

- Docs: the October planning documents keep their design history without event wording. `docs/PRODUCT.md` and the original write-up folder are removed; the documentation site and `docs/BUSINESS.md` cover the product.
- NU8: escrow refunds, payouts and consolidations, browser bids and the trustee checks build and check transactions with NU8's consensus branch ID (`0x42E13092`; testnet from block 4,726,000, mainnet from 3,685,000). Since NU8 activated on testnet on 2026-12-11, nodes refused every transaction sealForge built, as it still carried NU7's branch ID, so testnet auctions could not settle (`docs/evidence/nu8.md`). Transactions stay version 6. The wallet crates and `pczt` have no NU8 release yet, so every librustzcash crate comes from one pinned commit through `[patch.crates-io]`, and `deny.toml` allows that one git source; `docs/VERSIONS.md` says when to move back to releases. Upgraded: `zcash_protocol` 0.12, `zcash_primitives` 0.32, `zcash_keys` 0.18, `zcash_address` 0.15, `zcash_proofs` 0.32, `zip321` 0.11, `orchard` 0.17 and `sapling-crypto` 0.10. The four browser WebAssembly modules are rebuilt. A trustee or browser built before this upgrade refuses requests built after it, and the other way round: update the coordinator, the CLI and the website together.
- Dependencies: `bip0039` 0.15 (the browser wallet's recovery phrases; same words and seeds), serde 1.0.230, chrono 0.4.46, tonic 0.14.11, hyper 1.13.1 and incrementalmerkletree 0.9.2.
- Fees follow ZIP 2009 (#66): from block 3,590,000 on Mainnet and 4,465,026 on Testnet, escrow refunds, payouts and consolidations, and bids from the browser wallet, pay 1,000 zatoshis per logical action instead of 5,000 (a two-action refund: 0.00002 ZEC instead of 0.0001). The rate is chosen by the transaction's target height (`sealforge_core::zip317`); regtest keeps the old rate. Recent blocks show both networks mining transactions at the new rate, and a full testnet auction's refunds and payout paid exactly 1,000 zatoshis per action (`docs/evidence/zip2009-fees.md`).
- Trustee checks re-vendored from frost-zec v0.2.2 (was `c417ced`): a fee is bounded by ZIP 2009's rate for a transaction that can still be mined after the reduction height. Until 1 February 2027 a fee up to the old rate passes with a warning, for coordinators that are not updated; from then on it is refused. Also newer chain checkpoints for the expiry bound, and the upstreamed form of the zero-change rule.
- Dependencies: rustls 0.23.48, sha2 0.11.3 and blake3 1.8.9. rustls now marks its ring backend deprecated because ring has no post-quantum key exchange; the lightwallet connection keeps ring, since it carries public chain data and transactions that are already signed. The four browser WebAssembly modules are rebuilt.

### Fixed

- Trustees refused every refund batch of a sealed auction in which a bidder didn't reveal: a check capped a batch at the refunds the published result lists, but a bid that was never revealed isn't listed and is owed its whole deposit. That cap is gone, in the CLI and the browser trustee page. Each note is still checked bid by bid against the chain, the result and the trustee's ledger, which already allowed an unlisted bid exactly its deposit. Found on testnet; nothing was paid wrongly, as the check failed closed. The browser signer module is rebuilt.
- `scripts/testnet-demo.sh` gives the simulated trustees a lightwallet server (`LIGHTWALLETD`, default `https://testnet.zec.rocks:443`); without one they refuse every refund batch.

### Security

- Trustees, the browser wallet and the coordinator's escrow wallet now refuse to sign a PCZT whose coin type is another network's: `pczt`'s Signer checks it against the signer's own network. Its Signer also checks each output's `user_address` against the output it describes (ZIP 374).
- `serde_json` 1.0.154 → 1.0.157 for RUSTSEC-2026-0649 (a `RawValue` deserialized from a map skipped JSON validation) and RUSTSEC-2026-0650 (deeply nested untrusted input could overflow the stack while parsing a `Value`). The WebAssembly modules are rebuilt with it.

### Fixed

- Docs and the example auction file still gave the minimum bidding and reveal window as 144 blocks and quoted 75-second block timings. They now match the code: 432 blocks (3 hours at 25-second blocks).

## [0.2.0-rc.1] - 2026-11-30

The release candidate for the independent security review commissioned by Zcash Community Grants ([docs/AUDIT.md](docs/AUDIT.md)). After the review's findings are fixed, this code runs on mainnet.

### Added

- Audit readiness package (`docs/AUDIT.md`): the release candidate, Tier 1 and Tier 2 scope with line counts, the properties to check, known issues and accepted risks, and build and test instructions, for the review ZCG commissions. (#119)
- Publication deadline: if the organiser hasn't published a closed auction's result by its `publish_by` time (`SF_PUBLISH_DEADLINE_HOURS` after close: 24 by default, 1 to 168), the coordinator publishes it itself, through the same code, audit-logged as a system action. Refunds no longer wait on a missing organiser. The deadline is on the auction view and in the organiser's console. (#116)
- Emergency pause for escrow movements: the operator stops every refund and payout with `POST /v1/admin/pause` (a public reason is required), without a restart, and lifts it the same way. Nothing is planned, built or broadcast while paused; scanning and confirmations go on. The pause survives restarts, is public on `GET /v1/status`, and the site shows a notice. `SF_REFUNDS_PAUSED` now turns it on at startup instead of stopping the refund worker.
- Limits on the public gRPC-web proxy (`infra/envoy-tls.yaml`): a call streams for at most 300 s (60 s with no data), at most 20 calls a second on average in bursts of 200, and at most 64 calls in flight to the upstream lightwallet server. Refused calls get `429` or `503` with the CORS headers. The limits are for the whole proxy; [DEPLOY-VPS.md](docs/DEPLOY-VPS.md#rate-limits) adds a per-visitor rule at the Cloudflare edge.
- ZIP 2005 key derivation for escrows (`sealforge_escrow::zip2005`): the trustees' shared `sk` from their contributions (draft ZIP 312), and `nk`, `qsk`, `qk` and `rivk` from it, checked against `orchard` and an independent implementation. (#108)
- Per-client API rate limits (GCRA) for reads and writes, keyed by a salted hash of the client address that is never stored or logged, plus a cap on requests in flight. Over-budget requests get `429` with `Retry-After`. (#77)
- Retention: 30 days after an auction is settled or cancelled, its escrow viewing key, escrow wallet file and bidders' refund addresses are erased, with an audit-log entry recording counts only. (#80)
- Protocol fee: an auction carries a rate of 0 or 5% to 15% of its proceeds, fixed before it opens and paid as a second output of the payout. Trustees refuse a payout with the wrong amount or address, or one that pays the fee twice; the auditor recomputes it. The operator sets an auction's rate through an admin endpoint (`SF_ADMIN_TOKEN`). (#75)
- Trustees vouch for their per-auction keys with a published long-term key, shown on the auction page and checked in the browser and by `sealforge-audit`. (#53)
- Trustee backups (`sealforge trustee backup`), and a sweep of an escrow from two trustees' backups with no coordinator (`sealforge escrow recover-start`, `recover-cosign`, `recover-finish`). (#52, #71)
- Trustees decode and check every escrow transaction before signing, in the CLI and the browser: every output must be owed, each refund goes to its bid's refund address read from the chain, and no note is paid twice. (#47, #48, #70)
- Co-signers confirm they were shown the same commitments before releasing a signature share. (#51)
- Reproducible WebAssembly builds in a pinned container, byte-checked in CI. (#69)
- Security policy with private vulnerability reporting. (#68)
- Public documentation site, protocol specification and shared cross-language test vectors. (#34, #35)

### Changed

- A mainnet coordinator refuses to start without `SF_DATA_KEY` and `SF_ADMIN_TOKEN`, or with `SF_DEV_CHAIN_HEIGHT`. The VPS compose file takes `SF_STACK_NAME`, `SF_IMAGE_TAG` and `SF_PG_PORT`, so a mainnet stack can run beside testnet, and every stack's `.env` must now set `SF_NETWORK` (docs/DEPLOY-VPS.md, "A mainnet stack"). (#118)
- **Escrow keys follow ZIP 2005.** The trustees agree on each escrow's `sk` during key generation: each sends the others a contribution inside its sealed round 2 message. `nk` and `rivk` are derived from it, so escrows stay recoverable through the ZIP 2005 Recovery Protocol if the current Orchard spend path is ever disabled. The coordinator no longer samples `nk` and `rivk`: it receives `nk ‖ qk` and a commitment to `sk` from each trustee and builds the escrow only if all three agree (`409 dkg_mismatch` otherwise). It never sees `sk` or `qsk`. Trustee backups are now version 2 and carry `sk`; version 1 strings still decode. `escrow local-dkg` writes the dealer's `escrow.sk`. Trustees and coordinator must run this version together; key generation started with older software must be restarted. (#108)
- librustzcash moved from pre-release pins to the final releases (`zcash_primitives` 0.31.1, `zcash_client_backend` 0.25.0, `zcash_client_sqlite` 0.23.0, `zcash_keys` 0.17.0, `zcash_protocol` 0.11.0, `pczt` 0.10.0), declared once in the workspace manifest. The WebAssembly modules are rebuilt against them. Under NU7 the default transaction expiry is now 120 blocks (ZIP 218, about 50 minutes at 25-second blocks); the browser wallet reads each payment's expiry from the transaction instead of assuming 40 blocks.
- Mainnet auctions open only when all three trustees have certified a long-term key, and the escrow check in browsers, the trustee CLI and `sealforge-audit` fails on mainnet otherwise. Per-auction value caps were decided against. (#78)
- Strict nonce-based Content Security Policy: `'unsafe-inline'` is gone from `script-src`; pages render per request with a fresh nonce. (#79)
- Escrow transactions stay under ZIP 218's per-block action limit: refunds wait behind a consolidation and large payouts split. (#43)
- Late payments are refunded before the organiser is paid. (#49)
- Batches that expire unmined are marked expired and rebuilt. (#50)
- The hosted site runs on a single server in Docker behind a Cloudflare tunnel. (#28, #33)

### Fixed

- A coordinator only creates auctions for its own network (`SF_NETWORK`). It accepted any network, so an organiser on the testnet site could have created a mainnet auction whose escrow address takes real ZEC that the coordinator would never scan. No such auction was ever created. An unknown `SF_NETWORK` is now refused at startup instead of running as testnet.
- Block-time estimates on the site use 25 s blocks on mainnet, as on testnet since NU7; they assumed 75 s and showed mainnet times three times too long. The minimum bidding and reveal window is 432 blocks (3 hours), the duration it was designed for; at 25 s blocks the old 144 blocks was 1 hour.
- The web wallet no longer assumes mainnet when the deployment doesn't set its network: it stays off instead.
- The regtest dev wallet and escrow examples (`--features dev-wallet`) build again. A Dependabot update had moved `secrecy` to 0.10, but the seed passed to `zcash_client_backend` must be its own `secrecy` 0.8 type. `secrecy` is pinned to librustzcash's version, and CI now runs clippy with the feature.
- Visitors on `sealforge.auction` no longer share one rate-limit budget. The edge Worker forwarded to a hostname in another Cloudflare zone, where Cloudflare replaces the visitor's address with a fixed Worker address; it now forwards to `origin.sealforge.auction` in its own zone and sets `x-real-ip` from Cloudflare's `cf-connecting-ip`.
- FROST signing nonces are consumed before a share is sent, and the escrow address is checkable by trustees and bidders, not only the coordinator (F9, F10). (#39)
- An open auction can no longer be cancelled while a bid may be unscanned. (#42)
- Malformed trustee lists, unverified escrows on any payment path, and a public page that differs from what trustees attested are all refused (F13, F14, F15). (#44, #45, #46)

### Security

- Trustees sign at round 2 only the transaction they committed their nonces to at round 1 (its sighash and every randomizer), in the CLI and the browser. A compromised coordinator could otherwise have swapped in new randomizers after seeing the commitments (F18, found in the preliminary review before the audit, #117).
- An auction opens only once the escrow holds the coordinator's minimum fee buffer (`SF_MIN_FEE_BUFFER_ZAT`: 0.05 ZEC by default on mainnet), because refunds reserve nothing for network fees and an auction with no winners would otherwise have nothing to pay them with. The buffer can be sent once the escrow is ready, and a ready auction whose buffer has arrived can't be cancelled, so it's never stranded. `GET /v1/status` shows the minimum, and `fund-fees` and the console default to what's missing. (F19, found in the preliminary review, #117)
- `url` 2.5.9 for RUSTSEC-2026-0592 (stack overflow in `Url::origin` on nested `blob:` URLs).
- Dependency updates for RUSTSEC-2026-0385 (`ctutils`), RUSTSEC-2026-0382 (`rustls-webpki`) and RUSTSEC-2026-0381 (`webpki-roots`), and Next.js 16.4.6 for seven advisories, including cross-client response injection in self-hosted deployments. (#76)
- Next.js 16.4.2 for that release's advisories. (#24)

## [0.1.0] - 2026-10-22

First public release: sealed-bid auctions in shielded ZEC with a 2-of-3 FROST escrow, deposit and sealed-reveal bid modes, uniform-price and first-price clearing, unlinkable refunds, bidder receipts with Merkle inclusion proofs, an auditor in the CLI and in the browser, an in-browser wallet, the organiser console and browser trustee signing, running on Zcash testnet.

[Unreleased]: https://github.com/Udoka-AM/sealForge/compare/v0.2.0-rc.1...HEAD
[0.2.0-rc.1]: https://github.com/Udoka-AM/sealForge/releases/tag/v0.2.0-rc.1
[0.1.0]: https://github.com/Udoka-AM/sealForge/releases/tag/v0.1.0
