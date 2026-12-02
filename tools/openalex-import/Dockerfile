# Contenedor de las herramientas de importación de OpenAlex (se usa en el servidor, dentro de Docker Compose).
# Solo trae Python y el cliente de PostgreSQL: el código, los datos descargados y los lotes se montan desde la carpeta
# del repositorio (ver el servicio "carga" en docker/docker-compose.prod.yml), así no hace falta reconstruir la imagen.
FROM python:3.12-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client \
 && rm -rf /var/lib/apt/lists/*

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONIOENCODING=utf-8

# Usuario sin privilegios; el UID debe coincidir con el del usuario del servidor que es dueño de la carpeta montada
ARG UID=1000
RUN useradd --create-home --uid ${UID} oscris
USER oscris
WORKDIR /app

ENTRYPOINT ["python", "-X", "utf8"]
CMD ["dspace_load.py", "--help"]
