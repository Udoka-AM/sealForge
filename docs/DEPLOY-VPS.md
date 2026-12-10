# Hosting the testnet site on one server

The hosted testnet site (`sealforge.udokaam.dev`, gRPC-web at `sealforge-lwd.udokaam.dev`) runs on a single Linux server in Docker, using [infra/vps/docker-compose.yml](../infra/vps/docker-compose.yml). It has run there since 2026-11-13, when it moved off a laptop.

| Container | Does |
|---|---|
| `postgres` | Coordinator database. Published on `127.0.0.1:5432` only, for the nightly backup |
| `coordinator` | API, scanner, refund scheduler. Escrow wallet files in a host directory (uid 10001) |
| `web` | The Next.js site. Proxies `/api/coordinator/*` to the coordinator server side |
| `envoy` | gRPC-web proxy to `testnet.zec.rocks:443`, for the browser wallet and in-browser audit |
| `cloudflared` | Cloudflare named-tunnel connector. Dials out, so the site needs no open inbound ports |

Server size: 4 cores, 8 GB RAM. A build needs about 25 GB free (the Rust and Next.js layers); the running stack needs far less.

## Layout on the server

Keep secrets outside the checkout:

```
/root/sealForge/                  git checkout of main
/opt/sealforge/.env               POSTGRES_PASSWORD, SF_COORDINATOR_ENV, SF_LWD_HOST, SF_CLOUDFLARED_DIR  (600)
/opt/sealforge/coordinator.env    SF_DATA_KEY, SF_INVITE_CODES, SF_NETWORK=testnet, SF_ZAINO_URL,
                                  SF_WALLET_DIR=/data/wallets, SF_LISTEN_ADDR=0.0.0.0:8080,
                                  SF_FEE_BPS, SF_FEE_UA, SF_ADMIN_TOKEN,
                                  SF_CLIENT_IP_HEADER=x-forwarded-for ...  (600)
/opt/sealforge/cloudflared/       config.yml (from infra/vps/cloudflared.example.yml) + credentials.json
                                  (600, owned by 65532)
/var/lib/sealforge/wallets/       escrow-<auction id>.sqlite  (700, owned by 10001)
/opt/sealforge/private/           optional preview bundles, read-only in `web` (root:1000, 750; docs/PREVIEWS.md)
```

Preview access (`SF_PREVIEW_SECRET`, `SF_PREVIEW_KEYS`) also goes in `/opt/sealforge/.env`; without both, previews are off.

`SF_DATA_KEY` also goes in the team password manager. Without it no backup can spend from an escrow.

## Protocol fee and admin token

`SF_FEE_UA` is the shielded address that receives the protocol fee. `SF_FEE_BPS` is the default rate for new auctions: 0 (no fee) or 500 to 1500 (5% to 15%). The hosted testnet site runs at 0. `SF_ADMIN_TOKEN` (32+ characters, `openssl rand -hex 32`) turns on the admin endpoints; keep it in the password manager with `SF_DATA_KEY`. To set one auction's rate before it opens:

```bash
curl -X PUT https://sealforge.udokaam.dev/api/coordinator/v1/admin/auctions/<CODE>/fee \
  -H "Authorization: Bearer $SF_ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"fee_bps": 750}'
```

The rate shows on the auction page and is fixed when the auction opens.

### Emergency pause

To stop every refund and payout at once (a suspected bug, a compromised trustee, a chain problem), pause escrow movements. Nothing is planned, built or broadcast while paused; the scanner keeps confirming what is already on chain, and funds stay in the escrows. The reason is shown on the site.

```bash
curl -X POST https://sealforge.auction/api/coordinator/v1/admin/pause \
  -H "Authorization: Bearer $SF_ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"paused": true, "reason": "Investigating a failed refund. Funds are safe in the escrow."}'
```

Resume with `{"paused": false}`. The pause is kept in the database, so restarting the coordinator doesn't lift it. `SF_REFUNDS_PAUSED=true` also turns it on at startup (for example after a restore); unsetting the variable doesn't turn it off.

## Rate limits

The coordinator limits each client's reads and writes (`SF_RATE_LIMIT_READS_PER_MIN`, `SF_RATE_LIMIT_WRITES_PER_MIN`). It only sees the web container, so the web app's proxy passes the visitor's address (Cloudflare's `CF-Connecting-IP`) in `x-forwarded-for`, and `SF_CLIENT_IP_HEADER=x-forwarded-for` tells the coordinator to use it. The address is hashed with a key drawn at startup and never stored or logged. The coordinator isn't published on any port, so only the proxy can set that header.

The gRPC-web proxy (`envoy`) has limits for the whole proxy, set in [infra/envoy-tls.yaml](../infra/envoy-tls.yaml): 300 s per call, 60 s with no data, 20 calls a second on average in bursts of 200, and 64 calls in flight upstream. Envoy can't tell visitors apart, because cloudflared carries them all over the same connections. For a limit per visitor, add a Cloudflare rate-limiting rule for the `SF_LWD_HOST` hostname (Security → WAF → Rate limiting rules; for example, 300 requests per 10 seconds per IP). The browser wallet asks for 400 blocks a call and retries after a refusal, so normal use stays well under it.

## Deploy a new version

A deploy restarts the live site. Do it on purpose, not as a side effect.

```bash
cd /root/sealForge && git pull --ff-only
docker compose -f infra/vps/docker-compose.yml --env-file /opt/sealforge/.env build web coordinator
docker compose -f infra/vps/docker-compose.yml --env-file /opt/sealforge/.env up -d
```

Before building, tag the running images so you can go back: `docker tag sealforge-web:local sealforge-web:prev` (same for the coordinator). To roll back, retag `:prev` as `:local` and run `up -d` again. Migrations only add, so an older coordinator still starts on a newer database; check `migrations/` before relying on that.

Old build layers pile up (tens of GB after a few builds). `docker builder prune --filter until=168h` clears them.

## Moving the site from another machine

This is how the site moved off the laptop. Total downtime was about a minute.

1. **Rehearse.** Build and start the stack on the server with no tunnel. Copy a `pg_dump -Fc` of the old database and the wallet directory across, restore, and compare `/v1/auctions/<code>`, `/result`, `/batches` and `/refunds` from both machines byte for byte.
2. **Copy for real.** Stop the old coordinator so nothing changes. Dump and restore again, copy the wallet files again (on macOS: `COPYFILE_DISABLE=1 tar --no-xattrs`, or `._*` files come along), and check row counts and wallet `sha256sum`s on both sides. Copy `SF_DATA_KEY` and `SF_INVITE_CODES` over a pipe, never through chat or a ticket. Start the coordinator.
3. **Switch the tunnel.** Start `cloudflared` on the server and wait for `Registered tunnel connection` twice in its log. For a moment both machines serve the tunnel. Stop the old connector at once: while both run, Cloudflare splits requests between them.
4. **Check.** `/`, an audit page, `/wallet` and `/api/coordinator/v1/chain` return 200, and **Rescan the chain in my browser** on an audit page reports that every published figure matches.
5. Keep the old machine's data, stopped, until the new one has run cleanly for a while. Never start its tunnel again.

## Backups

`/etc/cron.d/sealforge-backup` runs [scripts/backup.sh](../scripts/backup.sh) at 03:15 UTC through a small wrapper that reads its settings from a root-only file, so no secret sits in the crontab. See [infra/README.md](../infra/README.md#backups-task-56) for what is backed up, the restore drill and a real restore.

Backups must leave the server, or a lost server takes them with it. Set:

- `AGE_RECIPIENT`: an age public key. Keep the private key offline, like `SF_DATA_KEY`.
- An off-site copy, either or both:
  - **Pulled** (in use): another machine copies the encrypted files every day with [scripts/offsite-pull.sh](../scripts/offsite-pull.sh) over a key that can only read the backup directory. The server holds no credential for that machine. See [infra/README.md](../infra/README.md#off-site-copy).
  - **Pushed**: `BACKUP_REMOTE`, an rsync target such as a storage box, which `backup.sh` copies to after each run.

## A mainnet stack

A mainnet deployment runs as a second, separate stack from the same compose file, so testnet keeps running beside it. It shares nothing with the testnet stack: its own database, data key, wallet directory, admin token and tunnel.

| Setting | Where | Mainnet value |
|---|---|---|
| `SF_STACK_NAME` | the stack's `.env` | `sealforge-mainnet` (Docker project name; keeps containers and volumes apart) |
| `SF_IMAGE_TAG` | the stack's `.env` | `mainnet` (the web image bakes in the network and lightwallet host at build time) |
| `SF_PG_PORT` | the stack's `.env` | `5433` (loopback port for the stack's nightly backup) |
| `SF_NETWORK` | the stack's `.env` and `coordinator.env` | `mainnet` in both |
| `SF_MIN_FEE_BUFFER_ZAT` | `coordinator.env` (optional) | the fee buffer an auction needs before it opens: 5,000,000 (0.05 ZEC) by default on mainnet, at least 1,000,000 |
| `SF_LWD_UPSTREAM`, `SF_LWD_HOST` | the stack's `.env` | a mainnet lightwallet server for Envoy to forward to, and the public gRPC-web hostname |
| `SF_COORDINATOR_ENV`, `SF_WALLET_HOST_DIR`, `SF_CLOUDFLARED_DIR` | the stack's `.env` | the stack's own files: a new `SF_DATA_KEY`, a new `SF_ADMIN_TOKEN`, its own wallet directory and tunnel credentials |

The coordinator refuses to start on mainnet without `SF_DATA_KEY` and `SF_ADMIN_TOKEN` (the admin endpoints include the emergency pause), and refuses the test-network shortcuts (`SF_MIN_WINDOW_BLOCKS`, `SF_MAX_NOTES_PER_TX`, `SF_REFUND_DELAY_SECS`, `SF_DEV_CHAIN_HEIGHT`). Each coordinator only creates auctions for its own network. Every stack's `.env` must set `SF_NETWORK`: the web image has no default network, so a stack without it doesn't build.

## Public domain (Cloudflare Worker)

`sealforge.auction` is served by the `sealforge-edge` Worker in [infra/edge](../infra/edge). It forwards every request to the tunnel hostname `origin.sealforge.auction`, sends `www` to the bare domain, and keeps redirects on the public domain. Nothing is logged in the Worker.

The origin hostname has to be in the same Cloudflare zone as the Worker. When a Worker fetches a hostname in another zone, Cloudflare hides the visitor's address behind one fixed Worker address, so every visitor would share a single rate-limit budget. Within the zone the address passes through as on a direct visit. Moving the public domain to another zone means adding a tunnel hostname in that zone too:

1. An ingress rule `origin.<zone>` → `http://web:3000` in `<SF_CLOUDFLARED_DIR>/config.yml` (see [infra/vps/cloudflared.example.yml](../infra/vps/cloudflared.example.yml)), then `docker restart sealforge-cloudflared-1`.
2. A proxied DNS record in that zone: `CNAME origin` → `<tunnel id>.cfargotunnel.com`.
3. `ORIGIN_HOST` in [infra/edge/wrangler.jsonc](../infra/edge/wrangler.jsonc), then the deploy below.

To check, send about 40 write requests through the public domain from one address until they get `429`, and at the same time send one from a second address: it should still be accepted.

```bash
cd infra/edge
npx wrangler@4 secret put EDGE_KEY   # random value; marks requests that came through the Worker
npx wrangler@4 deploy
```

`EDGE_KEY` lets a future redirect rule on `udokaam.dev` send direct visits to `sealforge.auction` without looping on the Worker's own requests. Both hostnames serve the site for now.
