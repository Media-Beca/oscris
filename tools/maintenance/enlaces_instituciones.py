#!/usr/bin/env python3
"""Crea en bloque los enlaces documento -> institución y perfil -> institución que la carga dejó pendientes.

La carga de OpenAlex se lanzó con OSCRIS_SKIP_LINKS=1 (más rápida) y el segundo paso que añade esos enlaces con
metadata-import (~1 s por enlace, días para ~390.000) no llegó a ejecutarse. Este script los inserta directamente en la
tabla `relationship`, igual que los crearía DSpace:
  - tipos isOrgUnitOfPublication (documento -> institución) e isOrgUnitOfPerson (perfil -> institución);
  - left_place / right_place a continuación de los que ya tenga cada ítem (orden estable);
  - sin repetir los que ya existen (también si el perfil se fusionó y tiene varios ids de OpenAlex).
Después hay que REINICIAR el backend (cachés) y REINDEXAR (dspace index-discovery -b).

Uso, en el servidor (fuera de los contenedores; usa `docker exec` sobre la base de datos):
    python3 enlaces_instituciones.py [PAISES...]                 vista previa: lo hace en una transacción y la deshace
    python3 enlaces_instituciones.py [PAISES...] --aplicar       lo hace de verdad
PAISES: códigos de las cargas en tools/openalex-import/out/<PAIS>-all/lotes (por defecto, todos los que haya).
Al aplicar guarda los ids creados en la tabla oscris_enlaces_<fecha>. Deshacer:
    DELETE FROM relationship WHERE id IN (SELECT id FROM oscris_enlaces_<fecha>);
"""
import argparse
import csv
import glob
import os
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path

DB = os.environ.get('OSCRIS_DB_CONTAINER', 'oscris-db-1')
LOADS = Path(__file__).resolve().parents[1] / 'openalex-import' / 'out'
REF = 'dc.identifier.openalex:'
COLUMNS = {'relation.isOrgUnitOfPublication': 'isOrgUnitOfPublication', 'relation.isOrgUnitOfPerson': 'isOrgUnitOfPerson'}


def pairs(countries):
    csv.field_size_limit(10 ** 9)
    found = set()
    for country in countries:
        files = [f for f in glob.glob(str(LOADS / f'{country}-all' / 'lotes' / 'lote-*.csv'))
                 if not f.endswith(('.pendiente.csv', '.enlaces.csv'))]
        before = len(found)
        for name in files:
            with open(name, encoding='utf-8', newline='') as handle:
                for row in csv.DictReader(handle):
                    for column, kind in COLUMNS.items():
                        for ref in filter(None, (row.get(column) or '').split('||')):
                            found.add((kind, row['dc.identifier.openalex'], ref[len(REF):] if ref.startswith(REF) else ref))
        print(f'{country}: {len(files)} lotes, {len(found) - before} enlaces en los CSV', flush=True)
    return found


SQL = r"""
\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE pares (tipo text, l text, r text);
\copy pares FROM '/tmp/oscris-pares.tsv'
CREATE TEMP TABLE oa AS
  SELECT mv.text_value v, mv.dspace_object_id u FROM metadatavalue mv JOIN item i ON i.uuid = mv.dspace_object_id
  WHERE mv.metadata_field_id = (SELECT f.metadata_field_id FROM metadatafieldregistry f JOIN metadataschemaregistry s
        USING (metadata_schema_id) WHERE s.short_id = 'dc' AND f.element = 'identifier' AND f.qualifier = 'openalex');
CREATE INDEX ON oa (v);
ANALYZE oa;
CREATE TEMP TABLE nuevos AS
  SELECT DISTINCT t.id tipo, a.u l, b.u r
  FROM pares p JOIN relationship_type t ON t.leftward_type = p.tipo
  JOIN oa a ON a.v = p.l JOIN oa b ON b.v = p.r
  WHERE a.u <> b.u AND NOT EXISTS (SELECT 1 FROM relationship x WHERE x.left_id = a.u AND x.type_id = t.id AND x.right_id = b.u);
SELECT (SELECT count(*) FROM pares) AS enlaces_en_csv,
       (SELECT count(*) FROM pares p WHERE NOT EXISTS (SELECT 1 FROM oa WHERE v = p.l) OR NOT EXISTS (SELECT 1 FROM oa WHERE v = p.r)) AS sin_item_en_dspace,
       (SELECT count(*) FROM nuevos) AS enlaces_a_crear;
SELECT t.leftward_type, count(*) FROM nuevos n JOIN relationship_type t ON t.id = n.tipo GROUP BY 1;
CREATE TEMP TABLE creados (id int);
WITH lp AS (SELECT left_id, type_id, max(left_place) m FROM relationship WHERE type_id IN (SELECT DISTINCT tipo FROM nuevos) GROUP BY 1, 2),
     rp AS (SELECT right_id, type_id, max(right_place) m FROM relationship WHERE type_id IN (SELECT DISTINCT tipo FROM nuevos) GROUP BY 1, 2),
     ins AS (
       INSERT INTO relationship (id, left_id, type_id, right_id, left_place, right_place, latest_version_status)
       SELECT nextval('relationship_id_seq'), n.l, n.tipo, n.r,
              coalesce(lp.m, -1) + row_number() OVER (PARTITION BY n.l, n.tipo ORDER BY n.r),
              coalesce(rp.m, -1) + row_number() OVER (PARTITION BY n.r, n.tipo ORDER BY n.l), 0
       FROM nuevos n LEFT JOIN lp ON lp.left_id = n.l AND lp.type_id = n.tipo
                     LEFT JOIN rp ON rp.right_id = n.r AND rp.type_id = n.tipo
       RETURNING id)
INSERT INTO creados SELECT id FROM ins;
SELECT count(*) AS creados FROM creados;
SELECT t.leftward_type, count(*) AS total_tras_el_cambio FROM relationship r JOIN relationship_type t ON t.id = r.type_id GROUP BY 1 ORDER BY 1;
-- Comprobación: ningún enlace repetido ni posiciones duplicadas en un mismo ítem
SELECT count(*) AS posiciones_repetidas FROM (SELECT left_id, type_id, left_place FROM relationship
       WHERE type_id IN (SELECT DISTINCT tipo FROM nuevos) GROUP BY 1, 2, 3 HAVING count(*) > 1) x;
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('paises', nargs='*')
    parser.add_argument('--aplicar', action='store_true')
    args = parser.parse_args()
    countries = [c.upper() for c in args.paises] or sorted(p.name[:-4] for p in LOADS.glob('*-all'))
    found = pairs(countries)
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', suffix='.tsv', delete=False) as handle:
        handle.writelines(f'{k}\t{l}\t{r}\n' for k, l, r in sorted(found))
    subprocess.run(['docker', 'cp', handle.name, f'{DB}:/tmp/oscris-pares.tsv'], check=True)
    os.unlink(handle.name)
    stamp = datetime.now().strftime('%Y%m%d_%H%M')
    end = (f'CREATE TABLE oscris_enlaces_{stamp} AS SELECT id FROM creados;\nCOMMIT;\n'
           f"SELECT 'APLICADO; copia de los ids en oscris_enlaces_{stamp}' AS resultado;\n") if args.aplicar \
        else "ROLLBACK;\nSELECT 'VISTA PREVIA: no se ha cambiado nada' AS resultado;\n"
    result = subprocess.run(['docker', 'exec', '-i', DB, 'psql', '-U', 'dspace', '-d', 'dspace'],
                            input=SQL + end, text=True, capture_output=True)
    print(result.stdout)
    if result.returncode != 0:
        sys.exit(f'ERROR (no se ha cambiado nada):\n{result.stderr[-1500:]}')


if __name__ == '__main__':
    main()
