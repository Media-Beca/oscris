# Despliegue de OSCRIS en un servidor Linux

Guía para poner OSCRIS en producción con Docker Compose: HTTPS automático, secretos fuera de git y copias de seguridad.
La arquitectura está descrita en la cabecera de [docker/docker-compose.prod.yml](../docker/docker-compose.prod.yml).

## Requisitos

- Servidor Linux (Ubuntu 22.04/24.04 o similar) con **8 GB de RAM como mínimo** (el backend de DSpace usa 2 GB, Solr y la
  compilación del frontend piden más), 2 o más vCPU y disco para la base de datos y los archivos (empezar con 40 GB).
- Docker Engine 24 o superior con el plugin Compose v2 (`docker compose version`).
- Un dominio con registro DNS tipo A hacia la IP del servidor y los puertos **80 y 443** abiertos. Los demás puertos
  (5432, 8080, 8983, 4000) **no se publican**; no abrirlos en el cortafuegos.

## 1. Primera instalación

```bash
git clone https://github.com/<cuenta>/oscris.git /opt/oscris && cd /opt/oscris

cp .env.example .env
chmod 600 .env
# Editar .env: DOMAIN, ACME_EMAIL y POSTGRES_PASSWORD (generar con: openssl rand -hex 24)

docker compose --env-file .env -f docker/docker-compose.prod.yml up -d --build
docker compose --env-file .env -f docker/docker-compose.prod.yml ps
```

La primera vez, el frontend tarda unos minutos en compilarse y el backend en crear las tablas (hasta 2-3 minutos). Cuando
`ps` muestre todos los servicios como `healthy`/`running`, el sitio responde en `https://<DOMAIN>`.

### Crear el administrador

La contraseña la escribes tú en el comando; no queda en ningún archivo ni en el historial del repositorio.

```bash
docker compose --env-file .env -f docker/docker-compose.prod.yml exec dspace \
  /dspace/bin/dspace create-administrator -e admin@tu-dominio.org -f Nombre -l Apellido -p 'CONTRASEÑA_LARGA' -c es
```

Usa una contraseña larga y única, distinta de la de desarrollo.

## 2. Llevar los datos que ya están cargados (opcional)

Los datos (OpenAlex ya importado) **no están en git**. Se mueven con un respaldo de la base de datos y del assetstore
hecho en la máquina de desarrollo. En el servidor, con la pila arrancada:

```bash
# Pasar los archivos al servidor (scp/rsync) y, dentro de /opt/oscris:
docker compose --env-file .env -f docker/docker-compose.prod.yml stop ui dspace proxy

# Reemplazar la base de datos
docker compose --env-file .env -f docker/docker-compose.prod.yml exec -T db psql -U dspace -d postgres \
  -c "DROP DATABASE dspace WITH (FORCE);" -c "CREATE DATABASE dspace OWNER dspace;"
docker compose --env-file .env -f docker/docker-compose.prod.yml exec -T db \
  pg_restore -U dspace -d dspace --no-owner --no-privileges < db-AAAAMMDD-HHMM.dump

# Restaurar los archivos cargados (volumen assetstore)
docker run --rm -v oscris_assetstore:/assetstore -v "$PWD":/backup docker.io/alpine:3 \
  sh -c 'cd /assetstore && tar xzf /backup/assetstore-AAAAMMDD-HHMM.tar.gz'

# Levantar de nuevo y reconstruir el índice del buscador (Solr no va en el respaldo)
docker compose --env-file .env -f docker/docker-compose.prod.yml up -d
docker compose --env-file .env -f docker/docker-compose.prod.yml exec dspace /dspace/bin/dspace index-discovery -b
```

Con decenas de miles de documentos la reindexación tarda un buen rato; el buscador se va llenando mientras tanto.

## 3. Actualizar a una versión nueva

```bash
cd /opt/oscris
scripts/backup.sh                       # siempre un respaldo antes de tocar nada
git pull
docker compose --env-file .env -f docker/docker-compose.prod.yml up -d --build
```

### Si cambiaron los filtros de búsqueda (`docker/dspace-config/discovery.xml`)

Los filtros los define el backend. OSCRIS monta su propia copia de `discovery.xml` sobre la de DSpace. Cuando ese
archivo cambia (también la primera vez que llega), hay que recrear el backend y actualizar el índice:

```bash
docker compose --env-file .env -f docker/docker-compose.prod.yml up -d --force-recreate dspace
# Cuando "ps" muestre el backend como healthy:
docker compose --env-file .env -f docker/docker-compose.prod.yml exec dspace /dspace/bin/dspace index-discovery -f
```

`-f` actualiza el índice sin vaciarlo: el sitio sigue funcionando y los filtros nuevos se van completando. Con unos
81.000 ítems tarda varias horas (unas 4 en un portátil de desarrollo) y, hasta que termina, sus cifras están
incompletas. Conviene lanzarlo en una sesión que no se corte (`tmux`, `screen` o `exec -d`).

La copia corresponde a DSpace 10.1: antes de subir `DSPACE_VER` hay que repetir los cambios de OSCRIS (indicados al
principio del archivo) sobre el `discovery.xml` de la versión nueva.

Cambios de versión de DSpace (`DSPACE_VER` en `.env`) se hacen primero en un entorno de pruebas: el backend aplica las
migraciones de la base de datos al arrancar y no se pueden deshacer sin restaurar un respaldo.

## 4. Copias de seguridad

`scripts/backup.sh` guarda la base de datos y el assetstore en `./backups/` (ignorada por git, permisos 600) y conserva los
7 más recientes. Programarlo con cron y **copiar los respaldos fuera del servidor**:

```cron
0 3 * * *  cd /opt/oscris && scripts/backup.sh >> /var/log/oscris-backup.log 2>&1
```

Probar una restauración en otro entorno al menos una vez: un respaldo que nunca se probó no es una garantía.

## 5. Lista de comprobación de seguridad

- [ ] `.env` con permisos 600, fuera de git, con `POSTGRES_PASSWORD` única y larga.
- [ ] Cortafuegos: solo 22 (mejor limitado por IP), 80 y 443. Verificar con `ss -tlnp` que nada más escucha hacia fuera.
- [ ] Acceso por SSH solo con llave, sin contraseña ni login de root.
- [ ] Contraseña de administrador larga y única; no reutilizar la de desarrollo.
- [ ] Respaldos diarios copiados fuera del servidor y restauración probada.
- [ ] Actualizaciones del sistema operativo y de las imágenes de Docker aplicadas con regularidad.
- [ ] Correo saliente (SMTP) configurado si se van a permitir altas de usuarios y recuperación de contraseña.

## 6. Cargar datos de OpenAlex en el servidor (Jamaica, Cuba…)

Las herramientas de `tools/openalex-import` corren en un contenedor propio, el servicio `carga` (perfil opcional: no arranca
con `up`). Habla con el backend (`http://dspace:8080`) y con la base (`db:5432`) por la red interna, así que la carga puede
seguir días en el servidor sin depender de ningún portátil. Hay que tener hecha la instalación (sección 1) y, si se parte de
datos ya cargados, la restauración (sección 2) con el backend sano.

```bash
cd /opt/oscris
C="docker compose --env-file .env -f docker/docker-compose.prod.yml --profile carga"

# 1. Construir la imagen (una vez). CARGA_UID del .env debe ser el UID del usuario dueño de tools/openalex-import ("id -u")
$C build carga

# 2. Pasar al servidor lo que ya está descargado y preparado (no está en git), o volver a generarlo con los scripts:
rsync -a --info=progress2 tools/openalex-import/data tools/openalex-import/out usuario@servidor:/opt/oscris/tools/openalex-import/
#    (o, en el servidor: $C run --rm carga openalex_fetch.py JM  y  $C run --rm carga openalex_prepare.py JM --all ...)

# 3. Comprobar la conexión (lee el estado de la base con el backend en marcha)
DSPACE_ADMIN_PASSWORD='...' $C run --rm carga dspace_load.py status TT

# 4. Lanzar la tanda en segundo plano (tools/openalex-import/tanda.sh). Hace sola la copia de seguridad previa y luego, por país,
#    carga los lotes uno a uno y después el paso de documentos compartidos. Registro en tools/openalex-import/out/tanda-*.log
DSPACE_ADMIN_PASSWORD='...' $C run -d --name carga --entrypoint bash carga tanda.sh JM
#    Con hora de corte y varios países en orden (el corte usa la hora del servidor):
#    ... carga tanda.sh --hasta "2026-12-05 07:30" JM CU
docker logs -f carga          # seguimiento; Ctrl+C no detiene la carga

# 5. Parar a mano (termina el lote o bloque en curso y no empieza otro) y relanzar cuando se quiera
touch tools/openalex-import/out/PARAR
```

- `tanda.sh --help` explica las opciones: `--hasta` (no empieza un lote o bloque que no pueda terminar antes de la hora de corte),
  `--bloque N` (documentos compartidos por paso, 25 por defecto) y `--sin-compartidos`. Cada 24 h repite la copia de la base y
  conserva las 3 últimas en `tools/openalex-import/backups/`; al terminar escribe el resumen de lo cargado.
- La carga es por lotes y se puede interrumpir y reanudar: lanzar de nuevo `next` retoma en el siguiente lote que falte, y
  `dspace_load.py recover` desbloquea DSpace tras un apagado en plena carga (ver `tools/openalex-import/README.md`).
- Por seguridad el servicio no se reinicia solo (`restart: "no"`): si el servidor se reinicia a mitad de un lote, hay que
  ejecutar `recover` y relanzar.
- La contraseña del administrador se pasa al lanzar, no se guarda en el `.env`. El usuario es `DSPACE_ADMIN_EMAIL`.
- Los archivos `colecciones-XX.json` (en git) guardan los identificadores de las comunidades y colecciones **de la base con la
  que se hicieron**. Si se restauró la base de desarrollo, valen tal cual; si el servidor parte de una base vacía, hay que
  ejecutar antes `dspace_load.py setup XX`, que los crea y los reescribe.

## Solución de problemas

| Síntoma | Qué mirar |
|---|---|
| El proxy no obtiene el certificado | `docker compose ... logs proxy`: el DNS debe apuntar al servidor y los puertos 80/443 estar abiertos |
| Error 502 en `/server` | El backend sigue arrancando o falló: `docker compose ... logs dspace` |
| El login redirige mal o falla CORS | `DOMAIN` debe ser exactamente el dominio público; el backend confía en las cabeceras del proxy solo desde la subred `172.28.0.0/16` |
| El buscador aparece vacío tras restaurar datos | Falta reindexar: `dspace index-discovery -b` (paso 2) |
| El contenedor `ui` se reinicia al compilar | Falta memoria: la compilación pide unos 4 GB libres |
