# Pinned versions

Filled in during Milestone 1, task 1.2 (PRD open question Q1). Each row records the pin, where it is set, the reason, and when it was last verified.

"Verified" means: against testnet or the local NU6.3 regtest chain on the date given. Rows dated 2026-12-16 or later were verified against NU8 testnet. "Tests" means the workspace suites (`cargo test --workspace`, `pnpm test`) passed with this pin on the date given, which re-checks the build, not the network behaviour.

| Component | Version | Set in | Verified on | Tests pass on | Notes |
|---|---|---|---|---|---|
| Rust toolchain | 1.99.0 | `rust-toolchain.toml` | 2026-10-15 | 2026-11-13 | Bumped from 1.89 for sqlx 0.9 (needs ≥ 1.94) |
| Node | 22 LTS | `.nvmrc` | 2026-10-08 | 2026-11-13 (local run on Node 24) | |
| Next.js | 16.4.2 | `apps/web/package.json` | 2026-10-08 (as 16.4.0) | 2026-11-13 | |
| Zebra (`zebrad`) | 7.0.0-rc.0 (`zfnd/zebra`) | `scripts/regtest.sh` | 2026-10-15 | n/a | NU7 on testnet. Local regtest chain: `scripts/regtest.sh` |
| Zaino | 0.10.2 (`zingodevops/zaino:0.10.2-no-tls`, amd64) | `scripts/regtest.sh` | 2026-10-15 | n/a | Knows Ironwood (NU6.3) but not NU7's branch ID yet, so regtest activates up to NU6.3 |
| `zcash_client_backend` / `zcash_client_sqlite` | 0.25.0 / 0.23.0 at librustzcash `3479db4` | `Cargo.toml` `[patch.crates-io]` | 2026-12-16 (NU8 testnet auction `99GY0SKBWY`, [evidence/nu8.md](evidence/nu8.md)) | 2026-12-16 | Escrow wallets (`sealforge-chain`). The 0.25.0 / 0.23.0 releases build only pre-NU8 transactions, so every librustzcash crate comes from one commit of its `main` branch (see below) |
| `zcash_keys` / `zcash_protocol` | 0.18.0 / 0.12.0 at `3479db4` | `Cargo.toml` `[patch.crates-io]` | 2026-12-16 (NU8 testnet auction `99GY0SKBWY`, [evidence/nu8.md](evidence/nu8.md)) | 2026-12-16 | `zcash_keys` with `orchard` + `unstable-frost`. `zcash_protocol` knows NU8 (consensus branch `0x42E13092`) |
| `zcash_primitives` / `zcash_address` | 0.32.0 / 0.15.0 at `3479db4` | `Cargo.toml` `[patch.crates-io]` | 2026-12-16 (NU8 testnet auction `99GY0SKBWY`, [evidence/nu8.md](evidence/nu8.md)) | 2026-12-16 | Escrow PCZTs, trustee checks and the in-browser wallet (librustzcash compiled to WASM). With `non-standard-fees`: the release still charges 5,000 zatoshis per action at every height, so sealForge sets ZIP 2009's rate by height itself (`sealforge_core::zip317`, #66) |
| `pczt` | 0.10.0 at `3479db4` | `Cargo.toml` `[patch.crates-io]` | 2026-12-16 (NU8 testnet auction `99GY0SKBWY`, [evidence/nu8.md](evidence/nu8.md)) | 2026-12-16 | Has `shielded_sighash` and `apply_ironwood_signature`. Its Signer now takes the signer's network and refuses a PCZT for another one |
| `orchard` | 0.17.0 (lockfile) | `Cargo.toml` (`0.17`) | 2026-12-16 (NU8 testnet auction `99GY0SKBWY`, [evidence/nu8.md](evidence/nu8.md)) | 2026-12-16 | Ironwood value pool, `PostNu6_3` circuit. A deferred anchor (ZIP 374) is now `anchor: None` |
| `zcash_note_encryption` | 0.5.1 (lockfile) | `crates/sealforge-wallet/Cargo.toml`, `sealforge-scan` | 2026-10-17 | 2026-11-13 | Compact and full note decryption |
| FROST | `reddsa =0.5.2` (`frost` feature), `frost-rerandomized =3.0.0` | `Cargo.toml` | 2026-10-14 | 2026-11-13 | The FROST(Pallas, BLAKE2b-512) ciphersuite isn't in reddsa 0.6. See docs/spikes/frost-pczt.md |
| `reddsa` | 0.6.1 | `Cargo.toml` | 2026-10-14 | 2026-11-13 | Orchard's RedPallas; used to check FROST output verifies as a consensus signature |

The browser wallet is `sealforge-wallet`, librustzcash compiled to WebAssembly. Earlier plans named WebZjs and `zcash-devtool`; neither is used (see [01-PRD.md](01-PRD.md) Q1 and [PRODUCT.md](PRODUCT.md) for that design history).

## librustzcash at one commit, for NU8

NU8 activated on testnet at block 4,726,000 (2026-12-11) and activates on mainnet at block 3,685,000. Its consensus branch ID is `0x42E13092`. librustzcash still builds version 6 transactions under NU8, with the new branch ID; a transaction built with the 0.11 `zcash_protocol` carries NU7's branch ID and nodes refuse it ([evidence/nu8.md](evidence/nu8.md)).

`zcash_protocol` 0.12.0, `zcash_primitives` 0.32.0 and `orchard` 0.17.0 were released on 2026-12-14, but `zcash_client_backend` 0.25.0 and `zcash_client_sqlite` 0.23.0 still require the older pair, and `pczt` has no NU8 release. Their `main` branch already builds against the new ones, with no release planned yet. So that refunds and payouts can settle on testnet now and on mainnet after activation, every librustzcash crate sealForge uses comes from one commit, `3479db432b4bf51a87d0d73c426c8963d82f7418` (2026-12-16), through `[patch.crates-io]` in `Cargo.toml`. One commit keeps their types one. `deny.toml` allows that repository as a git source and no other.

Upstream frost-zec, whose signer checks `sealforge-verify` vendors, made the same choice for NU8 on 2026-12-12 (frost-zec#31). Move back to crates.io releases as soon as `zcash_client_backend`, `zcash_client_sqlite` and `pczt` are released for NU8: delete the `[patch.crates-io]` section and the `allow-git` entry, and rebuild the WebAssembly modules.
