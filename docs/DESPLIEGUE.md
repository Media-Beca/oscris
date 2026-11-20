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

## Solución de problemas

| Síntoma | Qué mirar |
|---|---|
| El proxy no obtiene el certificado | `docker compose ... logs proxy`: el DNS debe apuntar al servidor y los puertos 80/443 estar abiertos |
| Error 502 en `/server` | El backend sigue arrancando o falló: `docker compose ... logs dspace` |
| El login redirige mal o falla CORS | `DOMAIN` debe ser exactamente el dominio público; el backend confía en las cabeceras del proxy solo desde la subred `172.28.0.0/16` |
| El buscador aparece vacío tras restaurar datos | Falta reindexar: `dspace index-discovery -b` (paso 2) |
| El contenedor `ui` se reinicia al compilar | Falta memoria: la compilación pide unos 4 GB libres |
