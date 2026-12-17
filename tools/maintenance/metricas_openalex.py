#!/usr/bin/env python3
"""Métricas de OpenAlex para ordenar por "Más citado" y "Con más publicaciones" (campos oscris.citations y oscris.works).

Dos pasos:
    python3 metricas_openalex.py descargar   lee los ids de OpenAlex de documentos, perfiles e instituciones y consulta
                                             OpenAlex (de 50 en 50); guarda out/metricas-openalex.tsv. NO toca DSpace.
    python3 metricas_openalex.py aplicar     registra el esquema "oscris" (dspace registry-loader) y escribe los valores
                                             en la base de datos, en una transacción. Después: reiniciar backend y reindexar.
Valores en texto con ceros a la izquierda (000001234) para que el orden alfabético de Solr sea el numérico.
  documentos:   oscris.citations = cited_by_count
  perfiles:     oscris.citations y oscris.works = suma de cited_by_count / works_count de sus ids (un perfil fusionado
                tiene varios ids de OpenAlex que reparten sus trabajos)
  instituciones: igual que perfiles
"""
import argparse
import csv
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

DB = os.environ.get('OSCRIS_DB_CONTAINER', 'oscris-db-1')
BACKEND = os.environ.get('OSCRIS_BACKEND_CONTAINER', 'oscris-dspace-1')
OUT = Path(__file__).resolve().parents[1] / 'openalex-import' / 'out' / 'metricas-openalex.tsv'
API = {'W': 'https://api.openalex.org/works', 'A': 'https://api.openalex.org/authors', 'I': 'https://api.openalex.org/institutions'}
USER_AGENT = 'OSCRIS-metrics/0.1 (+https://oscris.org)'
PAD = 9
REGISTRY = """<?xml version="1.0" encoding="UTF-8"?>
<dspace-dc-types>
  <dspace-header><title>OSCRIS</title></dspace-header>
  <dc-schema><name>oscris</name><namespace>https://oscris.org/ns/oscris</namespace></dc-schema>
  <dc-type><schema>oscris</schema><element>citations</element>
    <scope_note>Citas recibidas según OpenAlex, con ceros a la izquierda (orden "Más citado")</scope_note></dc-type>
  <dc-type><schema>oscris</schema><element>works</element>
    <scope_note>Número de publicaciones según OpenAlex, con ceros a la izquierda (orden "Con más publicaciones")</scope_note></dc-type>
</dspace-dc-types>
"""


def psql(sql, stdin_extra=''):
    result = subprocess.run(['docker', 'exec', '-i', DB, 'psql', '-U', 'dspace', '-d', 'dspace', '-At', '-F', '\t'],
                            input=sql + stdin_extra, capture_output=True, text=True)
    if result.returncode != 0:
        sys.exit(f'Error en la base de datos: {result.stderr[-800:]}')
    return result.stdout


def openalex_ids():
    """uuid -> (tipo de entidad, [ids cortos de OpenAlex])"""
    rows = psql("""
        select i.uuid, t.text_value, o.text_value from item i
        join metadatavalue t on t.dspace_object_id = i.uuid and t.metadata_field_id = (select f.metadata_field_id
             from metadatafieldregistry f join metadataschemaregistry s using (metadata_schema_id)
             where s.short_id = 'dspace' and f.element = 'entity' and f.qualifier = 'type')
        join metadatavalue o on o.dspace_object_id = i.uuid and o.metadata_field_id = (select f.metadata_field_id
             from metadatafieldregistry f join metadataschemaregistry s using (metadata_schema_id)
             where s.short_id = 'dc' and f.element = 'identifier' and f.qualifier = 'openalex')
        where i.in_archive and t.text_value in ('Publication', 'Person', 'OrgUnit');""")
    items = {}
    for line in rows.splitlines():
        uuid, entity, value = line.split('\t')
        short = value.strip().rsplit('/', 1)[-1].upper()
        if short[:1] in API:
            items.setdefault(uuid, (entity, []))[1].append(short)
    return items


def fetch(prefix, ids):
    url = f"{API[prefix]}?filter=openalex:{'|'.join(ids)}&per-page=200&select=id,cited_by_count" + \
          (',works_count' if prefix != 'W' else '')
    for attempt in range(6):
        try:
            request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
            with urllib.request.urlopen(request, timeout=60) as response:
                data = json.load(response)
            return {r['id'].rsplit('/', 1)[-1].upper(): (r.get('cited_by_count') or 0, r.get('works_count') or 0)
                    for r in data.get('results') or []}
        except (urllib.error.URLError, OSError, ValueError) as error:
            wait = 30 if getattr(error, 'code', None) == 429 else 3 * (attempt + 1)
            time.sleep(wait)
    print(f'  AVISO: sin respuesta para {len(ids)} ids de {prefix} (p. ej. {ids[0]})', flush=True)
    return {}


def download():
    items = openalex_ids()
    by_prefix = {}
    for _, (_, ids) in items.items():
        for i in ids:
            by_prefix.setdefault(i[0], set()).add(i)
    metrics = {}
    for prefix, ids in by_prefix.items():
        ids = sorted(ids)
        chunks = [ids[n:n + 50] for n in range(0, len(ids), 50)]
        print(f'{prefix}: {len(ids)} ids, {len(chunks)} consultas', flush=True)
        with ThreadPoolExecutor(max_workers=4) as pool:
            for n, result in enumerate(pool.map(lambda c: fetch(prefix, c), chunks), 1):
                metrics.update(result)
                if n % 500 == 0:
                    print(f'  {n}/{len(chunks)}', flush=True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    counts = {'Publication': 0, 'Person': 0, 'OrgUnit': 0}
    with open(OUT, 'w', encoding='utf-8', newline='') as handle:
        writer = csv.writer(handle, delimiter='\t', lineterminator='\n')
        for uuid, (entity, ids) in items.items():
            found = [metrics[i] for i in ids if i in metrics]
            if not found:
                continue
            counts[entity] += 1
            writer.writerow([uuid, 'citations', str(sum(c for c, _ in found)).zfill(PAD)])
            if entity != 'Publication':
                writer.writerow([uuid, 'works', str(sum(w for _, w in found)).zfill(PAD)])
    print(f'Guardado {OUT}: {counts} (ítems sin datos en OpenAlex: {len(items) - sum(counts.values())})')


def apply():
    if not OUT.exists():
        sys.exit(f'Falta {OUT}: ejecutar antes "descargar"')
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', suffix='.xml', delete=False) as handle:
        handle.write(REGISTRY)
    subprocess.run(['docker', 'cp', handle.name, f'{BACKEND}:/tmp/oscris-types.xml'], check=True)
    os.unlink(handle.name)
    result = subprocess.run(['docker', 'exec', BACKEND, '/dspace/bin/dspace', 'registry-loader', '-metadata',
                             '/tmp/oscris-types.xml'], capture_output=True, text=True)
    print('registry-loader:', (result.stdout + result.stderr).strip().splitlines()[-1:] or 'ok')
    subprocess.run(['docker', 'cp', str(OUT), f'{DB}:/tmp/oscris-metricas.tsv'], check=True)
    print(psql(r"""
\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE m (u uuid, campo text, valor text);
\copy m FROM '/tmp/oscris-metricas.tsv'
CREATE TEMP TABLE f AS SELECT f.metadata_field_id id, f.element campo FROM metadatafieldregistry f
  JOIN metadataschemaregistry s USING (metadata_schema_id) WHERE s.short_id = 'oscris' AND f.element IN ('citations', 'works');
SELECT CASE WHEN count(*) = 2 THEN 'campos oscris.citations y oscris.works registrados' ELSE 'FALTAN CAMPOS' END FROM f;
DELETE FROM metadatavalue WHERE metadata_field_id IN (SELECT id FROM f);
INSERT INTO metadatavalue (metadata_field_id, text_value, place, confidence, dspace_object_id)
  SELECT f.id, m.valor, 0, -1, m.u FROM m JOIN f USING (campo) JOIN item i ON i.uuid = m.u;
SELECT f.campo, count(*), max(mv.text_value) FROM metadatavalue mv JOIN f ON f.id = mv.metadata_field_id GROUP BY 1;
COMMIT;
"""))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('paso', choices=['descargar', 'aplicar'])
    args = parser.parse_args()
    download() if args.paso == 'descargar' else apply()


if __name__ == '__main__':
    main()
