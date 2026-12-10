# Performance pass (task 5.5)

Measured 2026-10-15 on an Apple M3 Pro laptop, against the local regtest stack (release builds). TRD §2.8 targets.

| Metric | Target | Measured | How |
|---|---|---|---|
| Clearing computation, 20,000 bids | < 1 s | **12.8 ms**, covering selection, clearing and the Merkle root | `cargo run --release -p sealforge-core --example bench_close` (best of 5) |
| API reads, p95 | < 300 ms | **2–12 ms** at 20 concurrent clients | `ab -n 2000 -c 20` on `/v1/chain` (26k req/s), `/v1/auctions` (2.2k req/s), `/v1/auctions/{code}` (3.7k req/s), `/v1/auctions/{code}/result` (2.0k req/s) |
| API writes, p95 | < 800 ms | **13.6 ms** (p99 40.7 ms) at 10 concurrent clients | 500 SF-Sig-signed `POST /v1/auctions` (validation, 3 trustee invites, audit log) |
| Bid detection lag | ≤ 2 blocks | **≤ 25 s** (one scanner tick) plus ~0.1 s to sync and record, so under one 75 s block | Coordinator log: `Scanning Historic(445..449)` → `recorded escrow payments` 88 ms later |
| Auditor rescan, CLI | < 15 s for 3,500 blocks | **0.08 s for 646 blocks** of local chain | `sealforge-audit --from 1 --to 646` |
| Page JS, auction page | < 200 KB gzipped | **176 KB** (bid flow 192 KB, console 179 KB) | Production build. Every `/_next/static` script on the page, `gzip -9` |

## Auditor rescan on mainnet blocks (2026-11-30, #63)

Mainnet now carries real Orchard and Ironwood traffic, so the auditor's rescan was timed on it: `cargo run --release -p sealforge-chain --example rescan_bench -- mainnet https://zec.rocks:443 <from> <to>`, the same trial decryption as `sealforge-audit` and the browser Audit page (`sealforge_scan::EscrowScanner`), with a fresh random escrow key (the cost doesn't depend on the key). Apple M3 Pro laptop, public lightwallet server over the internet, release build.

| Range | Blocks | Orchard and Ironwood actions | Total (download and decrypt) | Trial decryption |
|---|---|---|---|---|
| 3,625,000 to 3,628,455 (one day, late November) | 3,456 | 5,780 | **4.0 s** | 0.72 s (0.124 ms per action) |
| 3,363,000 to 3,376,000 (about 3.75 days around the zkSNARKs sale of 15 to 17 September) | 13,001 | 44,312 | **5.5 s** | 3.83 s (0.086 ms per action) |

Target: under 15 s for 3,500 blocks. A one-day auction range takes 4 s, mostly download; even the busiest days measured take under 6 s for 13,000 blocks. Mainnet produced 3,451 blocks in the 24 hours before the run, confirming the 25-second spacing since NU7.

### In the browser (2026-12-08)

The same ranges, scanned by the browser Audit page's WebAssembly scanner (`apps/web/public/scanner`, built from `sealforge-scan`) in Chromium 156 on the same laptop. A minimal page streamed `GetBlockRange` over gRPC-web through Envoy, run locally with the repository's `infra/envoy-tls.yaml` and pointed at `zec.rocks`, and passed each block to `Scanner.scan_block`, as `apps/web/src/lib/scanner.ts` does. The key was a fresh random mainnet escrow viewing key. Best of two runs:

| Range | Blocks | Total (download and decrypt) | Trial decryption |
|---|---|---|---|
| 3,625,000 to 3,628,455 | 3,456 | **1.8 s** | 1.4 s |
| 3,363,000 to 3,376,000 | 13,001 | **11.6 s** | 10.5 s |

Target: under 60 s for 3,500 blocks in the browser. A one-day auction range takes about 2 s. The browser's trial decryption is about twice the CLI's per action, but the stream is faster, because a local Envoy keeps one HTTP/2 connection open. On the hosted site the blocks travel through Cloudflare and the stack's own Envoy, which adds latency to the download, not to the decryption.

Not yet measured, because they need the hosted testnet stack (task 1.3):
- **LCP on 4G.** Needs Lighthouse against the deployed site.
