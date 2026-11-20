"""Quita de `dc.contributor.author` el texto de los autores que ya están vinculados a una Persona.

DSpace muestra a cada autor vinculado a una Persona como valor virtual de la relación; si su nombre además está como texto,
sale dos veces (ficha, tarjetas, listas, búsquedas). Los primeros lotes se cargaron con todos los autores como texto.
Se parte de la base de datos: por cada documento se empareja cada autor vinculado con un texto del mismo nombre (sin tildes
ni mayúsculas) y se deja el resto. Es idempotente: lo ya corregido no vuelve a salir.

Uso (DSPACE_PASSWORD en el entorno; el informe no cambia nada):
    python fix_linked_author_text.py report
    python fix_linked_author_text.py apply [--limit N] [--validate]   # CSV de actualización con metadata-import
"""
import argparse
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path

import dspace_load as dl
from openalex_prepare import name_key

HERE = Path(__file__).parent
CHUNK = 500  # filas por importación


def candidates():
    """[(uuid del documento, [(place, texto)], textos que se conservan)] solo para los documentos con algo que quitar."""
    publication = json.loads(dl.collections_file('DO').read_text(encoding='utf-8'))['uuids']['Publication']
    texts = defaultdict(list)
    for line in dl.psql(f"""
select m.dspace_object_id, m.place, m.text_value from metadatavalue m
join metadatafieldregistry f on f.metadata_field_id = m.metadata_field_id and f.element = 'contributor' and f.qualifier = 'author'
join collection2item c on c.item_id = m.dspace_object_id and c.collection_id = '{publication}'
order by m.dspace_object_id, m.place"""):
        uuid_value, place, text = line.split('|', 2)
        texts[uuid_value].append((int(place), text))
    linked = defaultdict(list)
    for line in dl.psql("""
select r.left_id, p.text_value from relationship r
join relationship_type t on t.id = r.type_id and t.leftward_type = 'isAuthorOfPublication'
join metadatavalue p on p.dspace_object_id = r.right_id
join metadatafieldregistry f on f.metadata_field_id = p.metadata_field_id and f.element = 'familyName'
order by r.left_id, r.left_place"""):
        uuid_value, name = line.split('|', 1)
        linked[uuid_value].append(name)

    result = []
    for uuid_value, values in texts.items():
        pending = [name_key(name) for name in linked.get(uuid_value, [])]
        if not pending:
            continue
        kept = []
        for place, text in values:
            key = name_key(text)
            if key in pending:
                pending.remove(key)  # un vinculado por cada texto con su nombre
            else:
                kept.append(text)
        if len(kept) != len(values):
            result.append((uuid_value, values, kept))
    return result, texts, linked


def report():
    result, texts, linked = candidates()
    removable = sum(len(values) - len(kept) for _, values, kept in result)
    print(f'Documentos con autores: {len(texts)}; con autores vinculados: {len(linked)}')
    print(f'Documentos a corregir: {len(result)}; textos a quitar: {removable}')
    emptied = sum(1 for _, _, kept in result if not kept)
    print(f'  de ellos, se quedan sin ningún texto de autor (todos vinculados): {emptied}')
    # documentos donde un vinculado no encontró su texto (nombre distinto): el autor seguirá apareciendo solo una vez
    unmatched = 0
    for uuid_value, names in linked.items():
        keys = [name_key(t) for _, t in texts.get(uuid_value, [])]
        unmatched += sum(1 for n in names if name_key(n) not in keys)
    print(f'Vinculados sin texto con el mismo nombre (nada que quitar): {unmatched}')
    for uuid_value, values, kept in result[:3]:
        print(' ', uuid_value, [t for _, t in values], '->', kept)
    return result


def apply(limit, validate):
    result = report()
    if limit:
        result = result[:limit]
    dspace = dl.connect()
    directory = HERE / 'out' / 'DO-all' / 'autores'
    directory.mkdir(parents=True, exist_ok=True)
    for start in range(0, len(result), CHUNK):
        chunk = result[start:start + CHUNK]
        path = directory / f'autores-{start // CHUNK + 1:02d}.csv'
        with open(path, 'w', encoding='utf-8', newline='') as handle:
            writer = csv.writer(handle)
            writer.writerow(['id', 'dc.contributor.author'])
            writer.writerows([uuid_value, '||'.join(kept)] for uuid_value, _, kept in chunk)
        print(f'--- {path.name}: {len(chunk)} documentos', flush=True)
        dspace, status, text = dl.launch_and_wait(dspace, path, validate_only=validate, silent=validate is False)
        if validate:
            print(text[-1500:])
        path.unlink()
        if status != 'COMPLETED':
            raise SystemExit('Falló: no se sigue. Es idempotente: se puede volver a lanzar.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('command', choices=['report', 'apply'])
    parser.add_argument('--limit', type=int, default=0)
    parser.add_argument('--validate', action='store_true')
    args = parser.parse_args()
    if args.command == 'report':
        report()
    else:
        apply(args.limit, args.validate)
