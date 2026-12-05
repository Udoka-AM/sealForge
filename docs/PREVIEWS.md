# Access-gated partner previews

A preview is a private page on the site, shown only to people holding a personal access key. Partners use it to walk through a proposal before anything about it is public. The code in this repository is a content-free engine. Each preview's text, images and logos live in a bundle kept outside the repository and outside the Docker build context, mounted read-only into the web container at runtime.

Without a bundle and keys, the feature is off and every preview path returns the site's ordinary 404.

## How access works

1. The operator gives each viewer a personal key: 128 random bits, base64url. Only its SHA-256 hash is configured on the server, next to a label naming the viewer.
2. The viewer opens `/access` and enters the key, or follows a link of the form `/access#k=<key>`. The key travels in the URL fragment, which browsers never send to the server, so it doesn't reach any log. The page clears the fragment, then posts the key as same-origin JSON to `POST /api/preview/session`.
3. On a match the server sets the `__Host-sf_preview` cookie (`label.expiry.HMAC-SHA256`, HttpOnly, Secure, SameSite=Lax, 7 days) and the viewer lands on the first preview.
4. Every request checks the cookie again: its signature, its expiry, and that its label is still configured. Removing a viewer's line revokes them on the next request. Changing `SF_PREVIEW_SECRET` signs everyone out.

Signed-in viewers see a nav entry for each preview and a small "Private view" label with their own label on it. Nobody else sees either.

## Configuration

| Variable | Meaning |
|---|---|
| `SF_PRIVATE_DIR` | Bundle directory inside the container (`/srv/private` in `infra/vps/docker-compose.yml`) |
| `SF_PRIVATE_HOST_DIR` | Host directory mounted there read-only. Default `/opt/sealforge/private` |
| `SF_PREVIEW_SECRET` | Session signing secret, at least 32 characters. Generate it on the server (`openssl rand -base64 48`) and never print it |
| `SF_PREVIEW_KEYS` | `label:sha256hex,label:sha256hex,…`. Labels are 1–32 characters of `a-z`, `0-9` and `-`, starting with a letter or digit |

`SF_PREVIEW_SECRET` and `SF_PREVIEW_KEYS` go in `/opt/sealforge/.env` (mode 600). Previews are off unless both are valid.

To hash a key for `SF_PREVIEW_KEYS` without it reaching shell history: `read -rs K; printf %s "$K" | shasum -a 256`.

## Bundle layout

```
<SF_PRIVATE_DIR>/
  index.json                 {"previews": ["<slug>", …]}
  <slug>/preview.json        the manifest: title, nav label, theme, sections (types in apps/web/src/lib/preview/types.ts)
  <slug>/media/…             .webp .avif .jpg .png .svg only, at most four levels deep
```

A slug is up to 40 lowercase letters, digits and hyphens. It must not match an existing site route: the site route would win and the preview would never show. Every text field carries both `es` and `en`; the page is Spanish by default and English with `?lang=en`. Media is served from `GET /api/preview/media/<slug>/<path>` after the same session check. Paths are resolved, symlinks included, and must stay inside the slug's `media/` folder; other extensions, dot files and directories are refused.

Before syncing a bundle, check it carries no personal contact details (phone numbers, private emails) and that every image is cleared for this use.

## Deploying a bundle

```bash
rsync -a --delete bundle/ <host>:/opt/sealforge/private/
ssh <host> 'chown -R root:1000 /opt/sealforge/private && chmod -R u=rwX,g=rX,o= /opt/sealforge/private'
```

The web container runs as `node` (uid and gid 1000), so it needs group read; nothing else on the host does. Restart `web` after changing the keys or the secret. A bundle change needs no restart.

## What protects a preview

See the **Access-gated previews** row in [THREAT-MODEL.md](THREAT-MODEL.md). In short:
- The session is checked in the layout, in the page and in every route handler. Prefetch requests skip `src/proxy.ts`, so the proxy is never relied on.
- Private media never goes through `next/image`.
- Pages and media are marked `noindex`.
- Key attempts are limited to 5 per 15 minutes per client. The limit is keyed on a salted hash of the client address, which is never logged.

A viewer can still photograph their screen. Per-viewer keys and the on-page label make a leak traceable, and revocation cuts that viewer off.
