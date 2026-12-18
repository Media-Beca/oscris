#!/bin/bash
# Activa "Más citado" y "Con más publicaciones": descarga las citas de OpenAlex (con la clave del .env), las escribe,
# REINICIA DE VERDAD el backend (--force-recreate: así lee el discovery.xml con los órdenes nuevos), reindexa sin vaciar
# el índice y regenera los sitemaps. Registro: /docker/oscris/backups/metricas-<fecha>.log
set -u
SRC=/docker/oscris-src
MNT=$SRC/tools/maintenance
LOG=/docker/oscris/backups/metricas-$(date +%Y%m%d-%H%M).log
DC="docker compose --env-file /docker/oscris/.env -f docker-compose.prod.yml -f /docker/oscris/docker-compose.traefik.yml"
log() { echo "[$(date '+%F %T')] $*" >> "$LOG"; }
run() { log "\$ $*"; "$@" >> "$LOG" 2>&1; local rc=$?; log "-> código $rc"; return $rc; }
health() { docker inspect -f '{{.State.Health.Status}}' oscris-dspace-1 2>/dev/null; }

log "1. citas de OpenAlex"
if [ "${1:-}" != "--sin-descarga" ]; then
  cd $MNT && run python3 metricas_openalex.py descargar --rehacer || { log "ERROR en la descarga"; exit 1; }
fi
cd $MNT
# Sin este índice, borrar metadatos es lentísimo: cada fila borrada recorre toda la tabla para comprobar la clave
# parentmetadatavalue (18-dic: más de 1 h para 356.000 valores). Se crea una vez, sin bloquear la tabla.
run docker exec oscris-db-1 psql -U dspace -d dspace -c "CREATE INDEX CONCURRENTLY IF NOT EXISTS metadatavalue_parent_idx ON metadatavalue (parentmetadatavalue)"
run python3 metricas_openalex.py aplicar || { log "ERROR al aplicar las métricas: se para aquí"; exit 1; }

log "2. reinicio real del backend"
BEFORE=$(docker inspect -f '{{.State.StartedAt}}' oscris-dspace-1)
cd $SRC/docker && run $DC up -d --no-deps --force-recreate dspace
sleep 30
for i in $(seq 1 90); do [ "$(health)" = healthy ] && break; sleep 10; done
AFTER=$(docker inspect -f '{{.State.StartedAt}}' oscris-dspace-1)
[ "$(health)" = healthy ] && [ "$BEFORE" != "$AFTER" ] || { log "ERROR: el backend no se reinició bien ($BEFORE / $AFTER / $(health))"; exit 1; }
SORTS=$(curl -s "http://localhost:8080/server/api/discover/search?configuration=person" 2>/dev/null || docker exec oscris-ui-1 wget -qO- "http://dspace:8080/server/api/discover/search?configuration=person")
echo "$SORTS" | grep -q "oscris.citations" && log "órdenes nuevos activos" || log "AVISO: oscris.citations no aparece en las opciones de orden"

log "3. reindexado completo (index-discovery -f)"
run docker exec oscris-dspace-1 /dspace/bin/dspace index-discovery -f

log "4. sitemaps"
cd $SRC/tools/seo && run python3 sitemap_oscris.py --generar-dspace
log "FIN"
