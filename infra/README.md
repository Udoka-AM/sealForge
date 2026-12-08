# Infra

One VM per environment (staging = NU7 testnet, production = mainnet). See [docs/02-TRD.md §2.3 and §2.9](../docs/02-TRD.md).

| Service | Profile | Purpose |
|---|---|---|
| `postgres` | default | Coordinator database |
| `zebra` | `node` | Full node |
| `zaino` | `node` | Compact-block gRPC indexer (image pinned in task 1.3) |
| `envoy` | `node` | gRPC-web proxy for the browser scanner and wallet (`sealforge-scan`, `sealforge-wallet` as WASM) |
| `coordinator` | `app` | sealForge API, scanner, refund scheduler |
| `caddy` | `app` | TLS termination, IP-free access logs |

## Local development

```bash
cp .env.example .env
docker compose -f infra/docker-compose.yml up -d postgres
cargo run -p sealforge-coordinator
psql "$DATABASE_URL" -f seed/dev.sql
```

## Temporary hosting from a laptop

The hosted site no longer runs this way: since 2026-11-13 it runs on a server ([docs/DEPLOY-VPS.md](../docs/DEPLOY-VPS.md)). Don't start this script's named tunnel while the server serves it, or Cloudflare splits live traffic between the two.

For a short-lived demo, `scripts/host-local.sh start` runs the public site from this machine, against a public lightwallet server, so no node has to sync:

| Piece | Where |
|---|---|
| Coordinator | `127.0.0.1:8090`, local only (the website proxies to it) |
| Website | a public `https://…trycloudflare.com` URL (Cloudflare quick tunnel: no account, no router ports) |
| gRPC-web for the browser audit | a second tunnel → Envoy (`infra/envoy-tls.yaml`) → `zec.rocks:443` over TLS |
| State | `~/.sealforge-host/<network>/` (0700). `host.env` holds `SF_DATA_KEY`: back it up |

`scripts/host-local.sh status` shows what's running and the URLs; `stop` stops everything.

**Fixed hostnames.** With a Cloudflare named tunnel (`cloudflared tunnel login`, then `cloudflared tunnel create sealforge` and `cloudflared tunnel route dns sealforge <host>` for the site and the gRPC-web host), put `SF_HOST_TUNNEL`, `SF_HOST_WEB_HOST` and `SF_HOST_LWD_HOST` in `~/.sealforge-host/<network>/tunnel.env`. The script then serves both through that tunnel. The live instance uses `sealforge.udokaam.dev` and `sealforge-lwd.udokaam.dev`.

**Tunnel protocol.** The tunnels connect over HTTP/2 (outbound TCP) by default. QUIC needs outbound UDP to port 7844; on networks that block it, the tunnel drops and the site returns Cloudflare error 1033 (HTTP 530). Set `SF_HOST_TUNNEL_PROTOCOL=quic` (or `auto`) to change it.

**Test-network wallet.** `cargo run --release -p sealforge-chain --features dev-wallet --example dev_wallet -- testnet <wallet.sqlite> <seed-file> address|balance|send|pay-many|bid|reveal` is a small wallet for faucet TAZ and demo bids. `bid` builds the same memo and receipt as the browser (sealed when given a price) with the wallet's own address for refunds, so run one wallet per simulated bidder; `pay-many` funds them in one transaction. It refuses mainnet.

**An auction in an hour (test networks).** Mainnet keeps 144-block windows and hours-long refund delays. On testnet (25-second blocks) put `SF_MIN_WINDOW_BLOCKS=30` and `SF_REFUND_DELAY_SECS=20,120` in `~/.sealforge-host/testnet/demo.env`: the coordinator then accepts 12-minute bidding and reveal windows and sends refunds within two minutes of publishing. Both settings are refused on mainnet.

Limits of laptop hosting: the URLs change on every start, nothing is served while the machine sleeps (the script runs `caffeinate`, but a closed lid on battery still sleeps), and `zec.rocks` is trusted for liveness only. It can't move funds, and a hidden payment fails the audit against any other server. Check a lightwallet server first with `cargo run --release -p sealforge-chain --example probe_lightwalletd -- https://zec.rocks:443` (mainnet is on Ironwood, branch id `37a5165b`).

## Deploy (task 6.2)

For the hosted testnet site on a single server (Docker, `infra/vps/docker-compose.yml`, Cloudflare Tunnel, moving the data off another machine), follow [docs/DEPLOY-VPS.md](../docs/DEPLOY-VPS.md). The compose deploy below is the full-node layout.

```bash
docker compose -f infra/docker-compose.yml --profile node --profile app pull
docker compose -f infra/docker-compose.yml --profile node --profile app up -d
```

**Rollback:** set `SF_IMAGE_TAG` to the previous tag and re-run `up -d`. Pause refunds and payouts with the admin API (`POST /v1/admin/pause`, see docs/DEPLOY-VPS.md) or `SF_REFUNDS_PAUSED=true` at startup.

## Backups (task 5.6)

**What matters most:** each escrow's UFVK. It is stored in Postgres, encrypted with `SF_DATA_KEY`, and each trustee also keeps it with its key share and in its backup string (`sealforge trustee backup`). Losing the database and every backup, or `SF_DATA_KEY`, stops the coordinator, but not the funds: two trustees' backups hold the shares and the UFVK a spend needs (`sealforge escrow recover-check` drills this). `sealforge escrow recover-start`, `recover-cosign` and `recover-finish` sweep it to an agreed address with only those backups (#64). Everything else can be rebuilt: payments and memos by rescanning with the UFVK, and published results from the chain plus the published bid set.

| What | How | Where | Kept |
|---|---|---|---|
| Postgres | `scripts/backup.sh` nightly at 03:15 UTC (`pg_dump -Fc`), age-encrypted | VM `/var/backups/sealforge`; off-site by a daily pull ([below](#off-site-copy)), or pushed to `BACKUP_REMOTE` | 14 days on the VM, 90 off-site |
| Escrow wallet files (`SF_WALLET_DIR`) | Same script, tarball | Same | Same |
| `SF_DATA_KEY` | Never in a backup. Team password manager, plus a paper copy with the organiser | Offline | Forever |
| Backup encryption | `AGE_RECIPIENT` (age public key). The private key is held like `SF_DATA_KEY` | Offline | Forever |
| `SF_ADMIN_TOKEN` | Never in a backup. Team password manager. Rotate by replacing it in `coordinator.env` and restarting the coordinator | Offline | Until rotated |

```bash
# /etc/cron.d/sealforge-backup
15 3 * * * sealforge DATABASE_URL=... BACKUP_REMOTE=u123@u123.your-storagebox.de:sealforge AGE_RECIPIENT=age1... /opt/sealforge/scripts/backup.sh >> /var/log/sealforge-backup.log 2>&1
```

The RPO is 24 h. Funds never depend on data newer than the last backup: a lost day of DB rows is recovered by the scanner (payments) and by trustees re-signing any batch that wasn't confirmed.

### Off-site copy

A machine other than the server pulls the encrypted files once a day with [scripts/offsite-pull.sh](../scripts/offsite-pull.sh). Pulling means the server holds no credential for the off-site machine, so someone who takes the server can't delete or overwrite the copies. On the server the pull key can only run a read-only rsync of the backup directory, from one address:

```text
# /root/.ssh/authorized_keys on the server
command="/usr/bin/rrsync -ro /var/backups/sealforge/",restrict,from="<off-site machine's Tailscale IP>" ssh-ed25519 AAAA... sealforge-backup-pull
```

The script copies only `*.age` files, refuses any file without an age header, never deletes a copy because the server pruned it, keeps 90 days, and exits non-zero (with a desktop notification on macOS) when the newest dump is more than 36 hours old. On macOS it runs daily from launchd ([infra/launchd/offsite-pull.plist](launchd/offsite-pull.plist)); a run missed while the machine sleeps starts on wake. Its log is `~/sealforge-backups/pull.log` and the time of the last good run is in `<DEST>/.last-ok`. macOS ships `openrsync`, which stalls against `rrsync`: install rsync from Homebrew.

A manual snapshot taken before a risky change (a migration, a retention run) is encrypted the same way, never left as a plain dump: `tar -cf - <dir> | age -r "$AGE_RECIPIENT" -o /var/backups/sealforge/snapshot-<what>-<stamp>.tar.age`. The nightly pruning on the server and the 90-day pruning off-site both match only `sealforge-*`, so snapshots stay until someone removes them.

To add a paid storage box later, set `BACKUP_REMOTE` on the server as well. The pulled copy stays useful as the one the server can't reach.

### Restore drill (monthly, and before mainnet)

```bash
age -d -i key.txt sealforge-<stamp>.dump.age > /tmp/drill.dump
ADMIN_URL=postgres://sealforge:...@localhost:5432/postgres \
SOURCE_URL=$DATABASE_URL SF_DATA_KEY=... \
  scripts/restore-drill.sh /tmp/drill.dump
```

From the off-site copy, on a machine with the local compose Postgres running (no `psql` needed on the host):

```bash
f=$(ls -t ~/sealforge-backups/vps/sealforge-2*.dump.age | head -1)
tmp=$(mktemp -d) && age -d -i /path/to/backup-age-key.txt "$f" > "$tmp/drill.dump"
read -rs SF_DATA_KEY && export SF_DATA_KEY    # typed, so it stays out of shell history
ADMIN_URL=postgres://sealforge:sealforge@localhost:5432/postgres \
PSQL="docker exec -i sealforge-postgres-1 psql" PG_RESTORE="docker exec -i sealforge-postgres-1 pg_restore" \
  scripts/restore-drill.sh "$tmp/drill.dump"
rm -rf "$tmp"; unset SF_DATA_KEY
```

The drill restores into a scratch database, `sealforge_restore_drill`, and never into the live one. It checks that every migration is present, that row counts match the source, and that **every escrow UFVK and refund address decrypts** with `SF_DATA_KEY`. Then boot a coordinator on the scratch DB with `SF_REFUNDS_PAUSED=true` and `SF_DEV_CHAIN_HEIGHT` set (so it doesn't scan or spend), and compare a published result with production. Record the run in `docs/evidence/backup-drill.md`.

### Real restore

1. Stop the coordinator: `docker compose ... stop coordinator`.
2. Restore the latest dump into a fresh `sealforge` database with `pg_restore --no-owner`, and restore the wallet tarball into `SF_WALLET_DIR`.
3. Start with `SF_REFUNDS_PAUSED=true`. Check `/readyz` and let the scanner catch up (`scanner_lag_blocks` ≤ 4).
4. Batches left `awaiting_signatures` restart their signing round on their own. Batches marked `broadcast` are confirmed by the scanner once mined.
5. Lift the pause with `POST /v1/admin/pause` and `{"paused": false}` once the checks pass.
