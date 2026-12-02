#!/bin/bash
# Tanda de carga de OpenAlex en OSCRIS para Linux (se usa en el servidor, dentro del contenedor "carga" o directamente).
#
# Para cada país indicado, en orden: carga sus lotes de uno en uno (`next`) y después el paso de documentos compartidos
# (`shared`, de N en N). Todo es idempotente: si se detiene o falla, se puede volver a lanzar y sigue donde quedó.
#
# Uso:
#   tanda.sh [--hasta "AAAA-MM-DD HH:MM"] [--bloque N] [--sin-compartidos] PAIS [PAIS...]
#     --hasta            hora de corte (hora del servidor): no empieza un lote ni un bloque que, por lo que han tardado los
#                        últimos, no pueda terminar antes. Sin esta opción no hay corte.
#     --bloque N         documentos compartidos por paso (por defecto 25: es lo máximo que se espera al parar en `shared`)
#     --sin-compartidos  solo lotes, sin el paso `shared`
#   Para parar a mano: crear el archivo out/PARAR (termina el lote o bloque en curso y no empieza otro).
#
# Requiere DSPACE_PASSWORD (y, dentro de Docker Compose, DSPACE_API y DSPACE_DB_HOST; ver el servicio "carga").
# Antes de empezar, y cada 24 h, hace una copia de la base de datos en backups/ (se conservan las 3 últimas).
# Registro: out/tanda-AAAAMMDD-HHMM.log. El resumen y la línea "FIN:" se escriben siempre al salir.
cd "$(dirname "$0")" || exit 1

HASTA=""; SHARED_BLOCK=25; WITH_SHARED=1; COUNTRIES=()
while [ $# -gt 0 ]; do
  case "$1" in
    --hasta) HASTA="${2:-}"; shift 2 ;;
    --bloque) SHARED_BLOCK="${2:-}"; shift 2 ;;
    --sin-compartidos) WITH_SHARED=0; shift ;;
    -h|--help) sed -n '2,19p' "$0"; exit 0 ;;
    -*) echo "Opción desconocida: $1"; exit 2 ;;
    *) COUNTRIES+=("${1^^}"); shift ;;
  esac
done
if [ ${#COUNTRIES[@]} -eq 0 ]; then echo "Indica al menos un país (p. ej. JM). Usa --help."; exit 2; fi
case "$SHARED_BLOCK" in ''|*[!0-9]*|0) echo "--bloque debe ser un número mayor que 0"; exit 2 ;; esac
if [ -z "$DSPACE_PASSWORD" ]; then echo "Falta la variable de entorno DSPACE_PASSWORD"; exit 1; fi

DEADLINE=0
if [ -n "$HASTA" ]; then
  DEADLINE=$(date -d "$HASTA" +%s 2>/dev/null) || { echo "Hora de corte no válida: $HASTA (formato \"AAAA-MM-DD HH:MM\")"; exit 2; }
fi

mkdir -p out backups
LOG=out/tanda-$(date +%Y%m%d-%H%M).log
STOP=out/PARAR
MARGIN=120            # segundos de colchón antes de la hora de corte
BACKUP_EVERY=86400    # segundos entre copias de la base de datos
DUR_LOT=(3600 3600 3600)   # duración de los últimos 3 lotes (al inicio, una estimación prudente)
DUR_SHARED=(2000 2000 2000) # ídem para los bloques de documentos compartidos
PYTHONIO="python -B -X utf8"
export PYTHONIOENCODING=utf-8

log() { echo "[$(date '+%F %T')] $*" | tee -a "$LOG"; }
stop_requested() { [ -e "$STOP" ]; }

finish() {
  log "Resumen de lo cargado:"
  for c in "${COUNTRIES[@]}"; do $PYTHONIO dspace_load.py status "$c" 2>&1 | grep -E "comunidad|Documentos|Investigadores|Instituciones" | tee -a "$LOG"; done
  log "FIN"
}
trap finish EXIT

# true si no cabe otro paso de la duración máxima reciente antes de la hora de corte (con 15 % y colchón)
no_time_for() {
  [ "$DEADLINE" -eq 0 ] && return 1
  local longest=$1; shift
  for x in "$@"; do [ "$x" -gt "$longest" ] && longest=$x; done
  [ $(( $(date +%s) + longest * 115 / 100 + MARGIN )) -gt "$DEADLINE" ]
}

backup() {
  local file=backups/tanda-$(date +%Y%m%d-%H%M).dump
  if [ -n "$DSPACE_DB_HOST" ]; then
    pg_dump -h "$DSPACE_DB_HOST" -U dspace -d dspace -Fc > "$file" 2> backups/pg_dump.err
  else
    docker exec "${DSPACE_DB_CONTAINER:-oscris-dspacedb}" pg_dump -U dspace -d dspace -Fc > "$file" 2> backups/pg_dump.err
  fi
  if [ $? -eq 0 ] && [ -s "$file" ]; then
    log "Copia de la base de datos: $file ($(stat -c %s "$file") bytes)"; LAST_BACKUP=$(date +%s)
    ls -1t backups/tanda-*.dump 2>/dev/null | tail -n +4 | xargs -r rm -f   # se conservan las 3 últimas
  else
    log "PARADO: la copia de la base de datos falló (ver backups/pg_dump.err)"; exit 1
  fi
}
maybe_backup() { [ $(( $(date +%s) - LAST_BACKUP )) -ge "$BACKUP_EVERY" ] && backup; }

rm -f "$STOP"
log "INICIO de la tanda (${COUNTRIES[*]}). Corte: ${HASTA:-ninguno}. Para parar: crear $STOP"
if [ "$DEADLINE" -ne 0 ] && [ "$(date +%s)" -ge "$DEADLINE" ]; then log "La hora de corte ya pasó; no se hace nada"; exit 0; fi
backup

stopped=0
for p in "${COUNTRIES[@]}"; do
  dir=out/$p-all/lotes
  if ! ls "$dir"/lote-*.csv > /dev/null 2>&1; then log "PARADO: no hay lotes preparados en $dir (¿se generaron con openalex_prepare.py?)"; exit 1; fi
  log "$p: $(ls "$dir"/lote-*.csv | wc -l) lotes"

  # ---- Lotes, de uno en uno ------------------------------------------------------------------------------------------------
  complete=0
  while true; do
    if stop_requested; then log "$p: PARADA pedida, no se empieza otro lote"; stopped=1; break; fi
    if no_time_for "${DUR_LOT[@]}"; then log "$p: CORTE, no hay tiempo para otro lote (hace falta ~$(( ${DUR_LOT[0]} / 60 )) min o más)"; stopped=1; break; fi
    maybe_backup
    t=$(date +%s)
    out=$($PYTHONIO dspace_load.py next "$dir" --count 1 2>&1); rc=$?
    echo "$out" >> "$LOG"
    d=$(( $(date +%s) - t ))
    if [ $rc -ne 0 ]; then log "PARADO por error en $p (lotes); revisar el registro y relanzar"; exit 1; fi
    if echo "$out" | grep -q "No quedan lotes pendientes"; then complete=1; break; fi
    DUR_LOT=("${DUR_LOT[1]}" "${DUR_LOT[2]}" "$d")
    log "$p: lote cargado en $(( d / 60 )) min $(( d % 60 )) s"
    rem=$(echo "$out" | grep -o "Lotes que faltan: [0-9]*" | tail -1 | grep -o "[0-9]*")
    if [ "$rem" = "0" ] || echo "$out" | grep -q "Se cargaron todos los lotes pendientes"; then complete=1; break; fi
  done
  [ $stopped -eq 1 ] && break

  # ---- Documentos compartidos con países ya cargados, de N en N ---------------------------------------------------------------
  if [ "$WITH_SHARED" -eq 1 ] && [ -f "$dir/compartidos.csv" ] && [ "$(wc -l < "$dir/compartidos.csv")" -gt 1 ]; then
    log "$p: arranca el paso shared ($(( $(wc -l < "$dir/compartidos.csv") - 1 )) documentos compartidos, de $SHARED_BLOCK en $SHARED_BLOCK)"
    t1=$(date +%s); updated=0
    while true; do
      if stop_requested; then log "$p: PARADA pedida en shared (llevamos $updated documentos); relanzar para continuar"; stopped=1; break; fi
      if no_time_for "${DUR_SHARED[@]}"; then log "$p: CORTE en shared, no hay tiempo para otro bloque (hace falta ~$(( ${DUR_SHARED[0]} / 60 )) min o más)"; stopped=1; break; fi
      maybe_backup
      t=$(date +%s)
      out=$($PYTHONIO dspace_load.py shared "$dir" --limit "$SHARED_BLOCK" 2>&1); rc=$?
      echo "$out" | tail -3 >> "$LOG"
      d=$(( $(date +%s) - t ))
      if [ $rc -ne 0 ]; then log "PARADO por error en $p (shared); revisar el registro y relanzar"; exit 1; fi
      n=$(echo "$out" | grep -o "actualizados: [0-9]*" | tail -1 | grep -o "[0-9]*"); n=${n:-0}
      updated=$(( updated + n ))
      DUR_SHARED=("${DUR_SHARED[1]}" "${DUR_SHARED[2]}" "$d")
      log "$p: bloque de $n documentos en $(( d / 60 )) min $(( d % 60 )) s (llevamos $updated)"
      # Menos de un bloque completo (o ninguno): ya no queda nada por actualizar
      if [ "$n" -lt "$SHARED_BLOCK" ]; then break; fi
    done
    [ $stopped -eq 1 ] && break
    log "$p: shared completo ($updated documentos en $(( ($(date +%s) - t1) / 60 )) min)"
  fi
  log "$p: completo"
done
if [ $stopped -eq 1 ]; then log "Tanda detenida a propósito: lo cargado está completo y se puede continuar relanzándola"; else log "Tanda completa"; fi
