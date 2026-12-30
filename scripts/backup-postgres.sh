#!/usr/bin/env sh
# Script Backup Harian PostgreSQL VELORA GOV (dijalankan via cron di server Pemda)
set -eu

TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="./backups"
mkdir -p "$BACKUP_DIR"

docker exec velora-gov-postgres-prod \
  pg_dump -U "${POSTGRES_USER:-velora_gov_prod}" "${POSTGRES_DB:-velora_gov}" \
  | gzip > "${BACKUP_DIR}/velora_gov_${TIMESTAMP}.sql.gz"

# Hapus backup lebih lama dari 30 hari
find "$BACKUP_DIR" -name "velora_gov_*.sql.gz" -mtime +30 -delete
echo "[VELORA Backup] Selesai: ${BACKUP_DIR}/velora_gov_${TIMESTAMP}.sql.gz"
