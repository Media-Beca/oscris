#!/usr/bin/env python3
"""Métricas para ordenar por "Más citado" y "Con más publicaciones" (campos oscris.citations y oscris.works).

    python3 metricas_openalex.py descargar [--max-consultas 900]
        Citas de cada DOCUMENTO según OpenAlex: primero de los datos ya descargados para la carga
        (tools/openalex-import/data/<PAIS>/works.jsonl.gz) y, para los que falten, de la API de OpenAlex de 50 en 50.
        OpenAlex limita a 1.000 consultas diarias sin clave de API: se para antes del límite y se puede repetir otro día
        (solo pide lo que falta). Guarda out/metricas-openalex.tsv (id de OpenAlex, citas). NO toca DSpace.

    python3 metricas_openalex.py aplicar
        Registra el esquema "oscris" (dspace registry-loader) y escribe, en una transacción:
          documentos:    oscris.citations = citas del documento
          perfiles:      oscris.works = documentos del perfil en OSCRIS; oscris.citations = suma de sus citas
          instituciones: igual que perfiles, con los documentos enlazados a la institución
        Después: reiniciar el backend y reindexar.
Valores en texto con ceros a la izquierda (000001234) para que el orden alfabético de Solr sea el numérico.
"""
import argparse
import gzip
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

DB = os.environ.get('OSCRIS_DB_CONTAINER', 'oscris-db-1')
BACKEND = os.environ.get('OSCRIS_BACKEND_CONTAINER', 'oscris-dspace-1')
IMPORT = Path(__file__).resolve().parents[1] / 'openalex-import'
OUT = IMPORT / 'out' / 'metricas-openalex.tsv'
API = 'https://api.openalex.org/works'
USER_AGENT = 'OSCRIS-metrics/0.2 (+https://oscris.org)'
REGISTRY = """<?xml version="1.0" encoding="UTF-8"?>
<dspace-dc-types>
  <dspace-header><title>OSCRIS</title></dspace-header>
  <dc-schema><name>oscris</name><namespace>https://oscris.org/ns/oscris</namespace></dc-schema>
  <dc-type><schema>oscris</schema><element>citations</element>
    <scope_note>Citas según OpenAlex, con ceros a la izquierda (orden "Más citado")</scope_note></dc-type>
  <dc-type><schema>oscris</schema><element>works</element>
    <scope_note>Número de documentos en OSCRIS, con ceros a la izquierda (orden "Con más publicaciones")</scope_note></dc-type>
</dspace-dc-types>
"""


class RateLimited(Exception):
    pass


def psql(sql):
    result = subprocess.run(['docker', 'exec', '-i', DB, 'psql', '-U', 'dspace', '-d', 'dspace', '-At', '-F', '\t'],
                            input=sql, capture_output=True, text=True)
    if result.returncode != 0:
        sys.exit(f'Error en la base de datos: {result.stderr[-800:]}')
    return result.stdout


def short(value):
    return (value or '').strip().rsplit('/', 1)[-1].upper()


def publication_ids():
    return {short(v) for v in psql("""
        select o.text_value from metadatavalue o
        join metadatavalue t on t.dspace_object_id = o.dspace_object_id and t.text_value = 'Publication'
         and t.metadata_field_id = (select f.metadata_field_id from metadatafieldregistry f join metadataschemaregistry s
             using (metadata_schema_id) where s.short_id = 'dspace' and f.element = 'entity' and f.qualifier = 'type')
        where o.metadata_field_id = (select f.metadata_field_id from metadatafieldregistry f join metadataschemaregistry s
             using (metadata_schema_id) where s.short_id = 'dc' and f.element = 'identifier' and f.qualifier = 'openalex');
        """).split() if v.strip()}


def api_key():
    """Clave de OpenAlex: variable OPENALEX_API_KEY o línea OPENALEX_API_KEY= de /docker/oscris/.env (nunca en el repo)"""
    key = os.environ.get('OPENALEX_API_KEY', '')
    env = Path('/docker/oscris/.env')
    if not key and env.exists():
        for line in env.read_text(encoding='utf-8').splitlines():
            if line.startswith('OPENALEX_API_KEY='):
                key = line.split('=', 1)[1].strip()
    return key


KEY = api_key()


def fetch(ids):
    url = f"{API}?filter=openalex:{'|'.join(ids)}&per-page=200&select=id,cited_by_count" + (f'&api_key={KEY}' if KEY else '')
    for attempt in range(4):
        try:
            request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
            with urllib.request.urlopen(request, timeout=60) as response:
                return {short(r['id']): r.get('cited_by_count') or 0 for r in json.load(response).get('results') or []}
        except urllib.error.HTTPError as error:
            if error.code == 429:
                raise RateLimited()
            time.sleep(3 * (attempt + 1))
        except (urllib.error.URLError, OSError, ValueError):
            time.sleep(3 * (attempt + 1))
    return {}


def download(max_requests):
    citations = {}
    if OUT.exists():
        for line in OUT.read_text(encoding='utf-8').splitlines():
            key, value = line.split('\t')
            citations[key] = int(value)
    for path in sorted((IMPORT / 'data').glob('*/works.jsonl.gz')):
        before = len(citations)
        with gzip.open(path, 'rt', encoding='utf-8') as handle:
            for line in handle:
                work = json.loads(line)
                # Solo si la descarga trae el campo (las de la carga no lo pidieron: no son un 0 real)
                if 'cited_by_count' in work:
                    citations.setdefault(short(work.get('id')), work.get('cited_by_count') or 0)
        print(f'{path.parent.name}: {len(citations) - before} documentos con citas (datos de la carga)', flush=True)
    wanted = sorted(publication_ids() - set(citations))
    print(f'Documentos de OSCRIS sin citas todavía: {len(wanted)} (clave de API: {"sí" if KEY else "no"})', flush=True)
    chunks = [wanted[n:n + 100] for n in range(0, len(wanted), 100)]
    done = 0
    try:
        for chunk in chunks[:max_requests]:
            found = fetch(chunk)
            citations.update(found)
            # Los que OpenAlex no devuelve (fusionados o retirados) cuentan como 0 para no pedirlos otra vez
            citations.update({i: 0 for i in chunk if i not in found})
            done += 1
            if done % 100 == 0:
                print(f'  {done}/{len(chunks)} consultas', flush=True)
    except RateLimited:
        print(f'OpenAlex: límite diario alcanzado tras {done} consultas; repetir mañana para el resto', flush=True)
    OUT.write_text(''.join(f'{k}\t{v}\n' for k, v in sorted(citations.items())), encoding='utf-8')
    missing = len(wanted) - sum(1 for i in wanted if i in citations)
    print(f'Guardado {OUT}: {len(citations)} documentos; faltan {missing}')


APPLY_SQL = r"""
\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE cit (oa text PRIMARY KEY, n bigint);
\copy cit FROM '/tmp/oscris-metricas.tsv'
CREATE TEMP TABLE campo AS SELECT f.metadata_field_id id, f.element nombre FROM metadatafieldregistry f
  JOIN metadataschemaregistry s USING (metadata_schema_id) WHERE s.short_id = 'oscris' AND f.element IN ('citations', 'works');
SELECT CASE WHEN count(*) = 2 THEN 'campos oscris.citations y oscris.works registrados' ELSE 'FALTAN CAMPOS' END FROM campo;
-- Citas de cada documento (un documento puede tener varios ids de OpenAlex: se toma el mayor)
CREATE TEMP TABLE doc AS
  SELECT o.dspace_object_id u, max(c.n) n FROM metadatavalue o
  JOIN cit c ON c.oa = upper(regexp_replace(o.text_value, '^.*/', ''))
  WHERE o.metadata_field_id = (SELECT f.metadata_field_id FROM metadatafieldregistry f JOIN metadataschemaregistry s
        USING (metadata_schema_id) WHERE s.short_id = 'dc' AND f.element = 'identifier' AND f.qualifier = 'openalex')
  GROUP BY 1;
CREATE INDEX ON doc (u);
-- Perfiles (isAuthorOfPublication: documento -> perfil) e instituciones (isOrgUnitOfPublication: documento -> institución)
CREATE TEMP TABLE agg AS
  SELECT r.right_id u, count(DISTINCT r.left_id) works, coalesce(sum(d.n), 0) citations
  FROM relationship r JOIN relationship_type t ON t.id = r.type_id
       AND t.leftward_type IN ('isAuthorOfPublication', 'isOrgUnitOfPublication')
  LEFT JOIN doc d ON d.u = r.left_id
  GROUP BY 1;
DELETE FROM metadatavalue WHERE metadata_field_id IN (SELECT id FROM campo);
INSERT INTO metadatavalue (metadata_field_id, text_value, place, confidence, dspace_object_id)
  SELECT (SELECT id FROM campo WHERE nombre = 'citations'), lpad(n::text, 9, '0'), 0, -1, u FROM doc
  UNION ALL
  SELECT (SELECT id FROM campo WHERE nombre = 'citations'), lpad(citations::text, 9, '0'), 0, -1, u FROM agg
  UNION ALL
  SELECT (SELECT id FROM campo WHERE nombre = 'works'), lpad(works::text, 9, '0'), 0, -1, u FROM agg;
SELECT c.nombre, t.text_value AS entidad, count(*), max(mv.text_value) AS maximo
FROM metadatavalue mv JOIN campo c ON c.id = mv.metadata_field_id
JOIN metadatavalue t ON t.dspace_object_id = mv.dspace_object_id AND t.metadata_field_id = (SELECT f.metadata_field_id
     FROM metadatafieldregistry f JOIN metadataschemaregistry s USING (metadata_schema_id)
     WHERE s.short_id = 'dspace' AND f.element = 'entity' AND f.qualifier = 'type')
GROUP BY 1, 2 ORDER BY 1, 2;
COMMIT;
"""


def apply():
    if not OUT.exists():
        sys.exit(f'Falta {OUT}: ejecutar antes "descargar"')
    values = [int(line.split('\t')[1]) for line in OUT.read_text(encoding='utf-8').splitlines() if line]
    if not values or sum(1 for v in values if v > 0) < len(values) * 0.05:
        sys.exit(f'Datos sospechosos: {sum(1 for v in values if v > 0)} de {len(values)} documentos con citas > 0. NO se aplica.')
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', suffix='.xml', delete=False) as handle:
        handle.write(REGISTRY)
    subprocess.run(['docker', 'cp', handle.name, f'{BACKEND}:/tmp/oscris-types.xml'], check=True)
    os.unlink(handle.name)
    result = subprocess.run(['docker', 'exec', BACKEND, '/dspace/bin/dspace', 'registry-loader', '-metadata',
                             '/tmp/oscris-types.xml'], capture_output=True, text=True)
    print('registry-loader:', result.returncode, (result.stdout + result.stderr).strip()[-300:])
    subprocess.run(['docker', 'cp', str(OUT), f'{DB}:/tmp/oscris-metricas.tsv'], check=True)
    print(psql(APPLY_SQL))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('paso', choices=['descargar', 'aplicar'])
    parser.add_argument('--max-consultas', type=int, default=9000)
    parser.add_argument('--rehacer', action='store_true', help='Descartar el archivo de métricas anterior')
    args = parser.parse_args()
    if args.rehacer and OUT.exists():
        OUT.rename(OUT.with_suffix('.tsv.descartado'))
    download(args.max_consultas) if args.paso == 'descargar' else apply()


if __name__ == '__main__':
    main()
