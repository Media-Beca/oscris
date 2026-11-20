#!/usr/bin/env bash
# Copia de seguridad de OSCRIS en producción: base de datos (pg_dump) + assetstore (archivos cargados).
# El buscador (Solr) no se respalda: se regenera con "dspace index-discovery -b" (ver docs/DESPLIEGUE.md).
#
# Uso, desde la raíz del repositorio en el servidor:
#   scripts/backup.sh                 # deja los archivos en ./backups/ (carpeta ignorada por git)
#   BACKUP_DIR=/mnt/respaldo KEEP=14 scripts/backup.sh
# Para automatizarlo, una línea de cron diaria, p. ej.:  0 3 * * *  cd /opt/oscris && scripts/backup.sh
#
# Los respaldos contienen todos los datos del repositorio: guardarlos con permisos restringidos y copiarlos fuera del
# servidor (otro disco o almacenamiento cifrado). Aquí quedan con permisos 600.
set -euo pipefail

cd "$(dirname "$0")/.."
COMPOSE=(docker compose --env-file .env -f docker/docker-compose.prod.yml)
BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP="${KEEP:-7}"
STAMP="$(date +%Y%m%d-%H%M)"

umask 077
mkdir -p "$BACKUP_DIR"

echo "[$(date '+%F %T')] Base de datos -> $BACKUP_DIR/db-$STAMP.dump"
"${COMPOSE[@]}" exec -T db pg_dump -U dspace -d dspace -Fc > "$BACKUP_DIR/db-$STAMP.dump"

echo "[$(date '+%F %T')] Assetstore -> $BACKUP_DIR/assetstore-$STAMP.tar.gz"
VOLUME="$("${COMPOSE[@]}" config --format json | python3 -c "import json,sys; print(json.load(sys.stdin)['name'] + '_assetstore')")"
docker run --rm -v "$VOLUME":/assetstore:ro -v "$(cd "$BACKUP_DIR" && pwd)":/backup docker.io/alpine:3 \
  tar czf "/backup/assetstore-$STAMP.tar.gz" -C /assetstore .

# Conserva solo los KEEP respaldos más recientes de cada tipo
for prefix in db assetstore; do
  ls -1t "$BACKUP_DIR"/"$prefix"-*.* 2>/dev/null | tail -n +"$((KEEP + 1))" | xargs -r rm -f --
done
echo "[$(date '+%F %T')] Listo. Respaldos conservados: $KEEP de cada tipo."
