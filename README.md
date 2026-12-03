# OSCRIS

**Open Science Caribbean Research Information System**: sistema de información de la producción científica del Caribe insular. Es un repositorio **DSpace 10.1** con un tema Angular
propio (`oscris`) y una carga de datos desde OpenAlex para los Estados del Caribe insular.

## Estructura del repositorio

| Carpeta | Contenido |
|---|---|
| [dspace-10.1-backend/](dspace-10.1-backend) | Código fuente de DSpace 10.1 (API REST). **No se modifica**: el despliegue usa la imagen oficial de Docker. |
| [dspace-10.1-frontend/](dspace-10.1-frontend) | DSpace Angular 10.1 con el tema propio en [src/themes/oscris/](dspace-10.1-frontend/src/themes/oscris). |
| [tools/](tools) | Utilidades propias: importación desde OpenAlex ([tools/openalex-import/](tools/openalex-import)) y generación de la geometría del mapa. |
| [docker/](docker) | Compose de desarrollo (override del oficial) y **compose de producción** con proxy HTTPS. |
| [scripts/](scripts) | Operación en el servidor (copias de seguridad). |
| [docs/](docs) | Guías: [despliegue en un servidor](docs/DESPLIEGUE.md). |

## Desarrollo local

Requisitos: Docker, Node.js 22 y Python 3.10 o superior.

```bash
# 1. Backend (base de datos, Solr y DSpace en Docker). El override va ÚLTIMO.
docker compose -p oscris \
  -f dspace-10.1-frontend/docker/docker-compose-rest.yml \
  -f dspace-10.1-frontend/docker/db.entities.yml \
  -f docker/docker-compose.oscris.yml up -d

# 2. Frontend en modo desarrollo (compila en 5-10 min la primera vez) -> http://localhost:4000
cd dspace-10.1-frontend
npm ci
NODE_OPTIONS=--max_old_space_size=6144 npm run start:dev
```

La configuración local del frontend está en [dspace-10.1-frontend/config/config.yml](dspace-10.1-frontend/config/config.yml)
(apunta a `localhost:8080`). Los valores de desarrollo de DSpace (usuario/clave por defecto de la base de datos) son los de la
imagen oficial y **no deben usarse en producción**.

Pruebas y lint del tema:

```bash
cd dspace-10.1-frontend
ESLINT_USE_FLAT_CONFIG=false npx eslint src/themes/oscris --ext .ts,.html
npx ng test --watch=false --configuration test --browsers=ChromeHeadless --include='src/themes/oscris/**/*.spec.ts'
```

## Datos (OpenAlex)

Los datos descargados, los lotes generados y las copias de la base **no se versionan** (están en `.gitignore`); se
regeneran con los scripts. Ver [tools/openalex-import/README.md](tools/openalex-import/README.md). La carga necesita las
credenciales de un administrador de DSpace en la variable de entorno `DSPACE_PASSWORD` (nunca en un archivo del repositorio).

## Producción

Ver [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md): Docker Compose con HTTPS automático (Caddy), secretos en un `.env` fuera de git
(plantilla en [.env.example](.env.example)), copias de seguridad y lista de comprobación de seguridad.

## Seguridad y secretos

- Ninguna contraseña, clave o dato personal está en el repositorio. Los secretos viven en `.env` (producción) o en
  variables de entorno (carga de datos).
- Si encuentras un secreto en el historial de git, trátalo como comprometido: cámbialo y avisa antes de borrar nada.
- Las vulnerabilidades del código de DSpace se reportan según [dspace-10.1-backend/SECURITY.md](dspace-10.1-backend/SECURITY.md).

## Licencias

DSpace (backend y frontend) se distribuye bajo la licencia BSD de DSpace; ver los archivos `LICENSE` y `NOTICE` de cada carpeta.
