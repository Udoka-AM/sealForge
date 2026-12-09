# Audit readiness package

This is what an independent security review of sealForge starts from: the target, the scope, the properties to check, what is already known, and how to build and test. It accompanies the audit commissioned by Zcash Community Grants through its ecosystem security partner. The code reviewed is the code that runs on mainnet once the findings are fixed; nothing is added between the audit and mainnet except those fixes.

## 1. Target

| | |
|---|---|
| Release candidate | tag `v0.2.0-rc.1` (the tag is the target; every file reference below is at that tag) |
| Repository | https://github.com/Udoka-AM/sealForge |
| Licence | MIT OR Apache-2.0 |
| What changed before the freeze | the [Audit candidate milestone](https://github.com/Udoka-AM/sealForge/milestone/2), one pull request per change |
| Toolchain | Rust 1.99.0 (`rust-toolchain.toml`), Node 22, pinned dependency versions in [VERSIONS.md](VERSIONS.md) and `Cargo.lock` |

The WebAssembly modules the browser runs (`apps/web/public/{auditor,scanner,signer,wallet}`) are reproducible builds of the tag: `scripts/build-wasm.sh` rebuilds them in a pinned container, each `BUILD.json` records the source commit and the module's SHA-256, and CI rebuilds them on every pull request and fails if a byte differs (`scripts/check-wasm-builds.sh`).

## 2. What sealForge does, in one paragraph

Sealed-bid auctions paid in shielded ZEC. A bidder pays a deposit to an auction's escrow address with a memo carrying a salted commitment to the bid and a fresh refund address. The escrow's spend key is a FROST 2-of-3 group key held by three trustees; the coordinator holds no share. At close the coordinator computes the result (uniform-price or first-price, deposit or sealed-reveal), publishes it with the escrow's incoming viewing key, and anyone can recompute it from the chain. Refunds and the seller's payout leave the escrow only when two trustees sign; each trustee decodes the transaction (a PCZT) and refuses anything not owed. Architecture: [docs/site/architecture.mdx](site/architecture.mdx). Protocol: [docs/site/protocol](site/protocol).

## 3. Scope

Line counts are at the freeze and include inline unit tests.

### Tier 1: the code that holds or proves funds (required before mainnet)

| Area | Code | Lines |
|---|---|---|
| Auction rules, memos, commitments, clearing, Merkle receipts, refund split, protocol fee (pure: no I/O, randomness or clocks) | `crates/sealforge-core` | 2,114 |
| Escrow keys: DKG, ZIP 2005 key components and the trustees' agreement on `sk`, rerandomized FROST signing, trustee backups | `crates/sealforge-escrow` (`dkg.rs`, `zip2005.rs`, `signing.rs`, `address.rs`, `backup.rs`) | 1,590 |
| Trustee checks before signing: PCZT decoding, sighash, outputs owed, refund ledger, fee rule (includes the vendored frost-zec co-signer checks, MIT) | `crates/sealforge-verify` | 2,043 |
| Escrow spends: view-only escrow wallets, PCZT building, consolidation, ZIP 218 action bound | `crates/sealforge-chain` | 1,401 |
| Independent result check from the chain (CLI and WebAssembly) | `crates/sealforge-scan`, `crates/sealforge-auditor` | 2,129 |
| Browser trustee signing | `crates/sealforge-signer-wasm`, `apps/web/src/components/console/trustee-signing.tsx`, `apps/web/src/lib/signer.ts` | 590 Rust, 854 TypeScript |
| Coordinator parts on the funds path: DKG relay and escrow creation, batch signing rounds, aggregation, batch building and broadcast, refund planning, close and publication, the emergency pause, admin endpoints | `crates/sealforge-coordinator/src/routes/{dkg,batches,admin}.rs`, `signing.rs`, `scanner.rs`, `refunds.rs`, `closer.rs`, `pause.rs` | 3,260 |
| Trustee command line: DKG, signing, backups, the coordinator-less sweep | `crates/sealforge-cli/src/{trustee,recover,keystore}.rs` | 2,484 |

### Tier 2: recommended before commercial sales

| Area | Code |
|---|---|
| The rest of the coordinator: API, request authentication (`auth.rs`, `sealforge-api/src/auth.rs`), rate limiting, retention, scanner ingest | `crates/sealforge-coordinator`, `crates/sealforge-api` |
| The in-browser wallet (librustzcash compiled to WebAssembly) | `crates/sealforge-wallet`, `apps/web/src/components/wallet` |
| The web app's receipt and key handling, CSP | `apps/web/src` |
| Deployment configuration | `infra/vps`, `infra/edge`, `docs/DEPLOY-VPS.md` |

### Out of scope

Cross-chain bidding (ShieldRamp, `packages/shieldramp`: a scoring module and a stub, not on any money path), marketing pages, and the documentation site's rendering. The refund unlinkability figure is a simulation result ([evidence/linkability.md](evidence/linkability.md)), not a property this review can confirm from code.

## 4. Properties to check

These are the claims sealForge makes. Each names where it is enforced.

1. **No single party can move escrowed funds.** Every spend needs a RedPallas signature under the FROST group key `ak`, which needs two of three trustee shares. The coordinator never holds a share (`sealforge-escrow::dkg`, `routes/dkg.rs`).
2. **A trustee signs only what is owed.** Before committing nonces and again before signing, each trustee decodes the PCZT, recomputes the sighash, checks every spend is the escrow's and every randomizer matches, and allows only: a consolidation that pays nobody; a payout of one output to the auction's payout address (plus at most one protocol-fee output of exactly the published fee, once); refunds of standard-size notes to each bid's own memo refund address, each within what its bid is owed (the published result's amount, or the full deposit for a bid the result doesn't list), checked against the chain and a durable ledger so no note is paid twice (`sealforge-verify`, `trustee.rs` `check_batch`, the browser's `checkTransaction`).
3. **Nonces are used once, and round 2 signs what round 1 committed to.** Nonces are deleted before any share leaves; a lost share is resent byte for byte only for identical inputs; round 2 refuses a transaction (sighash or randomizers) other than the one pinned at round 1 (F18); co-signers confirm they were shown the same commitments (#51).
4. **The escrow address belongs to the trustees.** Each trustee rebuilds the escrow address from its own key share and its own `sk` and signs an attestation; bidders' browsers, the trustees and the auditor check those attestations; on mainnet each trustee's per-auction key is certified by a published long-term key (F10, F13, F14, #53, #78).
5. **Escrow keys follow ZIP 2005.** The trustees agree on `sk` from one contribution each (draft ZIP 312 contributory generation), derive `nk`, `qsk`, `qk` and `rivk`, and report a commitment and `nk ‖ qk`; the coordinator builds the escrow only if all three agree and never sees `sk` or `qsk` (`zip2005.rs`, `routes/dkg.rs` `complete`).
6. **The result is a pure function of the chain.** Selection, clearing and the Merkle root are computed by `sealforge-core`, identically in the coordinator, the CLI auditor and the browser auditor, from payments decrypted with the published viewing key.
7. **Funds can't be stranded by a missing party or missing fees.** A missing organiser: the coordinator publishes at the deadline (#116). A missing coordinator: two trustees sweep the escrow from their backups alone (#52, #71). One missing trustee: any two of three sign. Refund fees: an auction opens only once the organiser's fee buffer is in the escrow, because refunds reserve nothing for fees (F19).
8. **The operator can stop all escrow movements at once** without a restart, and the pause survives restarts (#120).

## 5. Known issues and accepted risks

Recorded here so the review spends its time on what isn't known.

| Item | Status |
|---|---|
| Signing uses a fixed, coordinator-supplied randomizer through the deprecated `frost_rerandomized::sign`, because Orchard fixes α in the PCZT | Mitigated by pinning the transaction at round 1 (F18). Moving to an upstream-published ciphersuite with derived randomizers is Mainnet gate #60, blocked upstream |
| FROST from `reddsa =0.5.2` with `frost-rerandomized =3.0.0`, later than the versions NCC Group audited in 2023; `zcash_keys` built with `unstable-frost` | In scope as used |
| The trustees' contributions to `sk` travel sealed with X25519 (crypto_box). A party that records them and later has a quantum computer could learn `sk` and `qsk` | The same open issue as draft ZIP 312; relay packages are deleted when key generation completes (THREAT-MODEL known limit 2) |
| The contributory `sk` follows a draft (zcash/zips#895); there are no upstream test vectors for the ZIP 2005 `use_qsk` derivation | Checked against `orchard` for the shared steps and an independent implementation for the rest (`zip2005.rs` tests) |
| Fees after ZIP 2009 | Fixed after the tag (#66): escrow transactions and browser bids pay ZIP 2009's 1,000 zatoshis per action past the reduction height, through a non-standard `zcash_primitives` fee rule until librustzcash releases its own. The trustee checks (frost-zec v0.2.2) bound the fee by that rate, with the old rate accepted with a warning until 1 February 2027. Reviewers of the tag should also read this change |
| In deposit mode the coordinator and the trustees see bid amounts as they arrive | By design; sealed-reveal mode hides prices until the reveal window (THREAT-MODEL) |
| Trustee independence is a social property: keys prove who signed, not that three trustees are three organisations | Mainnet gate #56 |
| Rescan speed on mainnet blocks: measured, within target. One day of blocks takes 4.0 s in the CLI and 1.8 s in the browser ([evidence/perf.md](evidence/perf.md)) | #63, closed |

The full threat model, with every trust assumption: [THREAT-MODEL.md](THREAT-MODEL.md). Open design questions for reviewers: [docs/site/open-questions.mdx](site/open-questions.mdx).

## 6. Earlier findings

[SECURITY-REVIEW.md](SECURITY-REVIEW.md) lists every finding with its fix and test: F1 to F19, including seven reported by an outside reviewer (four High), and F18 and F19 from the preliminary review before this freeze. Its key-handling table says where each secret lives and what stealing it gives.

### The preliminary review before the freeze (#117)

A read-through of the Tier 1 code by the team, before tagging, so the external review starts from code already reviewed once.

| Area | Result |
|---|---|
| FROST signing (`sealforge-escrow::signing`), the CLI and browser signing rounds | **F18**: round 2 wasn't pinned to the transaction committed to at round 1. Fixed |
| Refund fees and liveness (`sealforge-core::refunds`, the open rules) | **F19**: refunds reserve nothing for fees, so an auction with no winners and no buffer couldn't refund. Fixed by requiring the fee buffer |
| Network configuration (#118) | A coordinator accepted auctions for another network; mainnet block times assumed 75 s; mainnet could start without the data key or admin token. Fixed in #122 |
| Batch signing endpoints (`routes/batches.rs`): who may commit, state inputs and share | No findings: every call is tied to the batch's auction, commitments and shares are accepted once, shares only from the two chosen signers, under a row lock |
| Trustee refund ledger (`sealforge-verify::refunds`) | No findings: notes must fit each bid's refund split across every batch signed, unlisted payments are refunded in full, the fee buffer can't be claimed as a refund, and the transaction must pay exactly the claimed notes |
| Refund planning (`refunds.rs`) | No findings: planned once per auction in one transaction guarded by the status change |
| Request authentication (`SF-Sig`) | No findings: the signature covers method, path and query, timestamp, nonce and the body's hash; the 60 s window is well inside the 10-minute nonce memory |
| The coordinator-less sweep (`recover.rs`) | No findings: the co-signer checks network, escrow, the other signer and the destination it typed, and runs the payout checks before committing and signing in one step |
| Clearing (`sealforge-core::clearing`) | No findings: checked arithmetic within `MAX_MONEY`, 128-bit fee arithmetic, a deterministic order, refunds by checked subtraction |

Not covered in depth by this pass, and so worth the external review's time: the scanner's ingest of payments and memos, the DKG relay's package handling beyond the ZIP 2005 changes, and the Tier 2 code (the browser wallet and the web app's key and receipt handling).

## 7. Build and test

```bash
# Rust: format, lint, tests (integration tests need Postgres)
docker compose -f infra/docker-compose.yml up -d postgres
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo clippy -p sealforge-chain --all-targets --features dev-wallet -- -D warnings
DATABASE_URL=postgres://sealforge:sealforge@localhost:5432/sealforge cargo test --workspace
cargo deny check

# Web
pnpm install --frozen-lockfile && pnpm lint && pnpm typecheck && pnpm test

# WebAssembly modules, reproducibly (Docker; compares with the committed bytes)
scripts/check-wasm-builds.sh

# A local Zcash chain for end-to-end runs (Zebra 7.0.0-rc.0 + Zaino 0.10.2)
scripts/regtest.sh up <miner-unified-address>
```

The test inventory at the tag is [evidence/test-inventory.md](evidence/test-inventory.md) (`scripts/test-inventory.sh`). End-to-end runs on regtest and testnet, including escrow spends signed by two trustees, are in [docs/evidence](evidence): `regtest-e2e.md`, `testnet-genesis.md`, `test-run.md`, `backup-drill.md`, `audit-rescan.md`.

## 8. How the code is built

sealForge is written with AI coding assistants as well as by hand. Every change is one pull request with its tests, documentation, threat-model update and changelog entry; anything that moves escrowed funds is run on a local regtest chain and recorded in `docs/evidence`. The rules automated contributors follow are in [AGENTS.md](../AGENTS.md). We say this so the review plan can account for it.

## 9. Contacts and disclosure

Findings: a private advisory on the repository ([SECURITY.md](../SECURITY.md)), or the contact address there. Fixes are made in public pull requests after the advisory, and credited.

## 10. Readiness checklist

| Item | Status |
|---|---|
| Tagged release candidate, CI passing on the tag | at `v0.2.0-rc.1` |
| Reproducible WebAssembly builds matching the tag | CI byte check |
| Threat model | [THREAT-MODEL.md](THREAT-MODEL.md) |
| Findings log | [SECURITY-REVIEW.md](SECURITY-REVIEW.md) |
| Test inventory | [evidence/test-inventory.md](evidence/test-inventory.md) |
| Scope, properties and known issues | this document |
| Open Mainnet gate issues | [Mainnet gate milestone](https://github.com/Udoka-AM/sealForge/milestone/1): #56 independent trustees, #57 this review, #60 upstream FROST ciphersuite, #62 off-site backup drill |
