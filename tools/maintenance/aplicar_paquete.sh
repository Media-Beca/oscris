#!/bin/bash
# Paquete posterior a la carga de Puerto Rico (dic-2026). Espera a que la tanda PR termine y, con una sola parada del
# backend y un solo reindexado:
#   1. copia de seguridad completa de la base de datos (pg_dump)
#   2. enlaces documento/perfil -> institución que la carga dejó pendientes (enlaces_instituciones.py)
#   3. métricas "Más citado" / "Con más publicaciones" (metricas_openalex.py)
#   4. limpieza de nombres de perfiles (limpiar-nombres-perfiles.sql)
#   5. URL permanentes al dominio oscris.org (uri-dominio.sql)
#   6. recrea el backend (lee el discovery.xml nuevo y vacía cachés)
#   7. detecta duplicados de nuevo y fusiona los de prueba decisiva (perfiles_duplicados.py + fusionar_perfiles.py)
#   8. reindexado completo SIN vaciar el índice (index-discovery -f: el sitio sigue funcionando mientras tanto)
#   9. regenera los sitemaps
# Uso: bash aplicar_paquete.sh        Registro: /docker/oscris/backups/paquete-<fecha>.log
set -u
SRC=/docker/oscris-src
IMP=$SRC/tools/openalex-import
MNT=$SRC/tools/maintenance
BK=/docker/oscris/backups
STAMP=$(date +%Y%m%d-%H%M)
LOG=$BK/paquete-$STAMP.log
DC="docker compose --env-file /docker/oscris/.env -f docker-compose.prod.yml -f /docker/oscris/docker-compose.traefik.yml"
mkdir -p $BK
log() { echo "[$(date '+%F %T')] $*" >> "$LOG"; }
run() { log "\$ $*"; "$@" >> "$LOG" 2>&1; local rc=$?; log "-> código $rc"; return $rc; }
running() { [ "$(docker inspect -f '{{.State.Running}}' carga 2>/dev/null)" = "true" ]; }
healthy() { [ "$(docker inspect -f '{{.State.Health.Status}}' oscris-dspace-1 2>/dev/null)" = healthy ]; }

log "inicio; esperando a que termine la tanda PR"
while running; do sleep 60; done
TANDA=$(ls -1t $IMP/out/tanda-*.log | head -1)
if ! grep -q "Tanda completa" "$TANDA"; then
  log "la tanda no terminó completa ($TANDA): NO se aplica nada"; exit 1
fi
log "tanda completa: $(grep -E 'compartidos actualizados|Documentos ' $TANDA | tail -3 | tr '\n' ' ')"

log "1. copia de seguridad"
docker exec oscris-db-1 pg_dump -U dspace -Fc dspace > $BK/dspace-$STAMP.dump 2>> "$LOG" \
  && log "copia: $(du -h $BK/dspace-$STAMP.dump | cut -f1) en $BK/dspace-$STAMP.dump" \
  || { log "ERROR en la copia de seguridad: NO se aplica nada"; exit 1; }

log "2. enlaces a instituciones"
cd $MNT && run python3 enlaces_instituciones.py --aplicar || { log "ERROR en enlaces: se para aquí"; exit 1; }

log "3. métricas"
run python3 metricas_openalex.py descargar --max-consultas 900
run python3 metricas_openalex.py aplicar || log "AVISO: métricas con error (se sigue)"

log "4. limpieza de nombres"
docker cp limpiar-nombres-perfiles.sql oscris-db-1:/tmp/ && \
  run docker exec oscris-db-1 psql -U dspace -d dspace -q -v aplicar=1 -f /tmp/limpiar-nombres-perfiles.sql

log "5. URL permanentes -> oscris.org"
docker cp uri-dominio.sql oscris-db-1:/tmp/ && \
  run docker exec oscris-db-1 psql -U dspace -d dspace -q -v aplicar=1 -f /tmp/uri-dominio.sql

log "6. recreando el backend"
cd $SRC/docker && run $DC up -d --no-deps --force-recreate dspace   # sin --force-recreate no se reinicia (17-dic)
sleep 30
for i in $(seq 1 90); do healthy && break; sleep 10; done
healthy || { log "ERROR: el backend no arranca; revisar (copia en $BK/dspace-$STAMP.dump)"; exit 1; }
log "backend sano"

log "7. duplicados de perfiles"
run $DC --profile carga run --rm --entrypoint bash carga -lc "cd /app && python -X utf8 perfiles_duplicados.py"
DUP=$(ls -1td $IMP/out/duplicados-* | head -1)
log "propuestas: $DUP"
run $DC --profile carga run --rm --entrypoint bash carga -lc \
  "cd /app && python -X utf8 fusionar_perfiles.py out/$(basename $DUP)/propuestas.csv --niveles decisiva --aplicar"

log "8. reindexado completo (index-discovery -f)"
run docker exec oscris-dspace-1 /dspace/bin/dspace index-discovery -f

log "9. sitemaps"
cd $SRC/tools/seo && run python3 sitemap_oscris.py --generar-dspace
log "FIN DEL PAQUETE"
