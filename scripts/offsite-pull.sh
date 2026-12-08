#!/usr/bin/env bash
# Off-site backup copy, pulled (Mainnet gate #62). Run on a machine other than
# the server, e.g. daily from launchd (infra/launchd/offsite-pull.plist) or cron:
#
#   BACKUP_SOURCE=root@100.x.y.z: BACKUP_SSH_KEY=~/.ssh/sealforge_backup_pull \
#   DEST=~/sealforge-backups/vps scripts/offsite-pull.sh
#
# Pulling, not pushing: the server holds no credential for this machine, so a
# compromised server can't delete or overwrite the off-site copies. On the
# server, the key is limited to read-only rsync of the backup directory:
#
#   command="/usr/bin/rrsync -ro /var/backups/sealforge/",restrict,from="<this machine's IP>" ssh-ed25519 AAAA...
#
# Only age-encrypted files (*.age) are copied, and each must carry an age
# header. Nothing is deleted when the server prunes its own copies: this side
# keeps KEEP_DAYS. Exits non-zero, with a desktop notification on macOS, when
# the newest database dump is older than MAX_AGE_HOURS.
set -euo pipefail

: "${BACKUP_SOURCE:?set BACKUP_SOURCE, e.g. root@100.x.y.z: (the rrsync key maps it to the backup directory)}"
: "${DEST:?set DEST, the local directory for the copies}"
BACKUP_SSH_KEY=${BACKUP_SSH_KEY:-$HOME/.ssh/sealforge_backup_pull}
KEEP_DAYS=${KEEP_DAYS:-90}
MAX_AGE_HOURS=${MAX_AGE_HOURS:-36}
RSYNC=${RSYNC:-rsync}

alert() {
  echo "offsite-pull: $1" >&2
  if command -v osascript >/dev/null; then
    osascript -e "display notification \"$1\" with title \"sealForge backups\"" || true
  fi
  exit 1
}

mkdir -p "$DEST"
chmod 700 "$DEST"

$RSYNC -rt --include='*.age' --exclude='*' \
  -e "ssh -i $BACKUP_SSH_KEY -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20" \
  "$BACKUP_SOURCE" "$DEST/" || alert "copy from the server failed (rsync exit $?)"
chmod 600 "$DEST"/*.age

# Every copy must be age ciphertext: a plaintext dump never sits here.
for f in "$DEST"/*.age; do
  [[ "$(head -c 21 "$f")" == "age-encryption.org/v1" ]] || alert "$(basename "$f") is not age-encrypted"
done

newest=$(ls -t "$DEST"/sealforge-2*.dump.age 2>/dev/null | head -1)
[[ -n "$newest" ]] || alert "no database dump in $DEST"
age_hours=$(( ($(date +%s) - $(stat -f %m "$newest" 2>/dev/null || stat -c %Y "$newest")) / 3600 ))
(( age_hours <= MAX_AGE_HOURS )) || alert "newest dump is ${age_hours} h old: is the server's nightly backup running?"

# Local retention, never touching the newest dump.
find "$DEST" -name 'sealforge-*.age' -mtime "+$KEEP_DAYS" ! -path "$newest" -delete

date -u +%Y-%m-%dT%H:%M:%SZ > "$DEST/.last-ok"
echo "offsite-pull ok: $(basename "$newest") (${age_hours} h old), $(ls "$DEST"/*.age | wc -l | tr -d ' ') files"
