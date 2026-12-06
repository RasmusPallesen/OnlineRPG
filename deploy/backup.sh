#!/bin/sh
# Tager en backup af spillets database og sletter backups ældre end 14 dage.
# Køres fra cron, fx kl. 04:17 hver nat:
#   17 4 * * * /home/<bruger>/onlinerpg/deploy/backup.sh
set -eu
cd "$(dirname "$0")/.."
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/onlinerpg}"
mkdir -p "$BACKUP_DIR"
FILE="$BACKUP_DIR/rpg-$(date +%Y-%m-%d_%H%M).sql.gz"
docker compose exec -T db pg_dump -U rpg --clean --if-exists rpg | gzip > "$FILE.tmp"
mv "$FILE.tmp" "$FILE"
find "$BACKUP_DIR" -name 'rpg-*.sql.gz' -mtime +14 -delete
echo "Backup gemt: $FILE"
