"""Aplica las fusiones de perfiles (Person) propuestas por perfiles_duplicados.py, a través de la API REST de DSpace.

Por defecto es una SIMULACIÓN: dice qué haría y no cambia nada. Con --aplicar, para cada pareja (principal <- duplicado):
  1. Guarda una copia completa del duplicado (metadatos y relaciones) en out/fusiones-<fecha>/copia.jsonl.
  2. Pasa al principal los documentos del duplicado: cambia el autor de cada relación (PUT .../rightItem), conservando
     el orden de autores del documento. Igual con sus instituciones (o borra la relación si el principal ya la tiene).
  3. Añade al principal el nombre del duplicado como variante (person.name.variant), su id de OpenAlex
     (dc.identifier.openalex: así las cargas futuras enlazan con el principal y no recrean el duplicado), sus años
     y su ORCID si el principal no tiene.
  4. Quita el id de OpenAlex al duplicado y lo borra (ya sin relaciones).
Al hacerlo por la API, DSpace actualiza el buscador solo: no hace falta reiniciar ni reindexar.

Seguridad: no fusiona si los ORCID difieren, si alguno de los dos ya no existe, si el duplicado queda con relaciones de
otro tipo, ni (con --excluir-coleccion) perfiles de una colección que se está cargando.

Uso (en el servidor, dentro del contenedor de carga):
    docker exec carga python -X utf8 fusionar_perfiles.py out/duplicados-<fecha>/propuestas.csv [--niveles decisiva]
           [--solo-aprobadas] [--limite N] [--excluir-coleccion UUID] [--aplicar]
"""
import argparse
import csv
import json
import sys
import urllib.error
import urllib.request
from collections import Counter
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from dspace_load import API, connect, psql  # noqa: E402

AUTHOR, ORG_OF_PUB, ORG_OF_PERSON = 'isAuthorOfPublication', 'isOrgUnitOfPublication', 'isOrgUnitOfPerson'


def send(dspace, method, path, body=None, content_type='application/json'):
    """Petición REST con cuerpo arbitrario (uri-list, json-patch). Reintenta si DSpace renueva el token CSRF o si la
    sesión caducó (401: el token dura ~30 min; se vuelve a iniciar sesión)."""
    for attempt in range(3):
        headers = {'Authorization': f'Bearer {dspace.token}'}
        if dspace.xsrf:
            headers['X-XSRF-TOKEN'] = dspace.xsrf
        data = None
        if body is not None:
            data = body.encode('utf-8') if isinstance(body, str) else json.dumps(body).encode('utf-8')
            headers['Content-Type'] = content_type
        request = urllib.request.Request(API + path, data=data, method=method, headers=headers)
        try:
            with dspace.opener.open(request, timeout=300) as response:
                dspace.xsrf = response.headers.get('DSPACE-XSRF-TOKEN') or dspace.xsrf
                raw = response.read()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as error:
            dspace.xsrf = error.headers.get('DSPACE-XSRF-TOKEN') or dspace.xsrf
            detail = error.read(400).decode('utf-8', 'replace')
            if error.code == 403 and 'CSRF' in detail.upper() and attempt < 2:
                continue
            if error.code == 401 and attempt < 2:
                dspace.__dict__.update(connect().__dict__)
                continue
            raise RuntimeError(f'HTTP {error.code} en {method} {path}: {detail[:200]}')


def relationships_of(uuid):
    """(id, tipo, left, right) de todas las relaciones del ítem, leídas de la base de datos (solo lectura)."""
    rows = psql(f"select r.id || '|' || t.leftward_type || '|' || r.left_id || '|' || r.right_id from relationship r "
                f"join relationship_type t on t.id = r.type_id where r.left_id = '{uuid}' or r.right_id = '{uuid}'")
    return [dict(zip(('id', 'type', 'left', 'right'), line.split('|'))) for line in rows]


def values(item, field):
    return [v['value'] for v in (item.get('metadata') or {}).get(field, [])]


def add_ops(item, field, new_values):
    """Operaciones JSON Patch para añadir valores a un campo (creándolo si el ítem no lo tiene)."""
    new_values = [v for v in dict.fromkeys(new_values) if v and v not in values(item, field)]
    if not new_values:
        return []
    if values(item, field):
        return [{'op': 'add', 'path': f'/metadata/{field}/-', 'value': {'value': v}} for v in new_values]
    return [{'op': 'add', 'path': f'/metadata/{field}', 'value': [{'value': v} for v in new_values]}]


def merge(dspace, main, dup, apply, backup, log):
    """Fusiona dup en main. Devuelve una descripción de lo hecho (o lanza RuntimeError con el motivo de no hacerlo)."""
    m = send(dspace, 'GET', f'/core/items/{main}')
    d = send(dspace, 'GET', f'/core/items/{dup}')
    for item in (m, d):
        if item.get('withdrawn') or not item.get('inArchive', True):
            raise RuntimeError(f"el ítem {item['uuid']} está retirado o no archivado")
        if values(item, 'dspace.entity.type') != ['Person']:
            raise RuntimeError(f"el ítem {item['uuid']} no es un perfil (Person)")
    orcid_m, orcid_d = (values(x, 'person.identifier.orcid')[:1] for x in (m, d))
    if orcid_m and orcid_d and orcid_m[0].upper() != orcid_d[0].upper():
        raise RuntimeError(f'ORCID distintos ({orcid_m[0]} / {orcid_d[0]})')

    rels_d = relationships_of(dup)
    rels_m = relationships_of(main)
    other = [r for r in rels_d if r['type'] not in (AUTHOR, ORG_OF_PERSON)]
    if other:
        raise RuntimeError(f"el duplicado tiene relaciones de otro tipo ({other[0]['type']})")
    pubs_m = {r['left'] for r in rels_m if r['type'] == AUTHOR}
    orgs_m = {r['right'] for r in rels_m if r['type'] == ORG_OF_PERSON}
    plan = []
    for r in rels_d:
        if r['type'] == AUTHOR:
            plan.append(('borrar', r) if r['left'] in pubs_m else ('mover', r))
        else:
            plan.append(('borrar', r) if r['right'] in orgs_m else ('mover', r))

    name_d = values(d, 'person.familyName')[:1]
    variants = [n for n in name_d + values(d, 'person.name.variant')
                if n and n not in values(m, 'person.familyName')]
    ops = (add_ops(m, 'person.name.variant', variants)
           + add_ops(m, 'dc.identifier.openalex', values(d, 'dc.identifier.openalex'))
           + add_ops(m, 'dc.coverage.temporal', values(d, 'dc.coverage.temporal'))
           + (add_ops(m, 'person.identifier.orcid', orcid_d) if not orcid_m else []))
    summary = (f"{sum(1 for a, r in plan if r['type'] == AUTHOR and a == 'mover')} documentos movidos, "
               f"{sum(1 for a, r in plan if r['type'] == ORG_OF_PERSON and a == 'mover')} instituciones movidas, "
               f"{sum(1 for a, _ in plan if a == 'borrar')} relaciones repetidas borradas, "
               f"variantes: {'; '.join(variants) or '-'}")
    if not apply:
        return summary

    backup.write(json.dumps({'fecha': datetime.now().isoformat(), 'principal': main, 'duplicado': dup,
                             'metadatos': d.get('metadata'), 'relaciones': rels_d}, ensure_ascii=False) + '\n')
    backup.flush()
    target = f'{API}/core/items/{main}'
    for action, r in plan:
        if action == 'borrar':
            send(dspace, 'DELETE', f"/core/relationships/{r['id']}")
        elif r['type'] == AUTHOR:      # documento (izquierda) -> persona (derecha)
            send(dspace, 'PUT', f"/core/relationships/{r['id']}/rightItem", target, 'text/uri-list')
        else:                          # persona (izquierda) -> institución (derecha)
            send(dspace, 'PUT', f"/core/relationships/{r['id']}/leftItem", target, 'text/uri-list')
    if ops:
        send(dspace, 'PATCH', f'/core/items/{main}', ops, 'application/json-patch+json')
    left = relationships_of(dup)
    if left:
        raise RuntimeError(f'el duplicado aún tiene {len(left)} relaciones; no se borra (revisar)')
    ids = values(d, 'dc.identifier.openalex')
    if ids:
        send(dspace, 'PATCH', f'/core/items/{dup}',
             [{'op': 'remove', 'path': f'/metadata/dc.identifier.openalex/{i}'} for i in reversed(range(len(ids)))],
             'application/json-patch+json')
    send(dspace, 'DELETE', f'/core/items/{dup}')
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('propuestas')
    parser.add_argument('--niveles', default='decisiva', help='Niveles a fusionar, separados por comas (decisiva,alta,media)')
    parser.add_argument('--solo-aprobadas', action='store_true', help='Solo filas con "si" en la columna "aprobar (si/no)"')
    parser.add_argument('--limite', type=int, default=0, help='Fusionar como máximo N parejas (para pruebas)')
    parser.add_argument('--excluir-coleccion', action='append', default=[],
                        help='UUID de colección: no tocar perfiles que pertenezcan a ella (p. ej. la que se está cargando)')
    parser.add_argument('--aplicar', action='store_true', help='Hacer los cambios (sin esto, solo simula)')
    args = parser.parse_args()

    levels = {x.strip() for x in args.niveles.split(',')}
    with open(args.propuestas, encoding='utf-8-sig', newline='') as handle:
        rows = [r for r in csv.DictReader(handle) if r['nivel'] in levels
                and (not args.solo_aprobadas or r['aprobar (si/no)'].strip().lower() in ('si', 'sí'))]
    excluded = set()
    for collection in args.excluir_coleccion:
        excluded.update(psql(f"select item_id from collection2item where collection_id = '{collection}'"))

    out = HERE / 'out' / f"fusiones-{datetime.now():%Y%m%d-%H%M}{'' if args.aplicar else '-simulacion'}"
    out.mkdir(parents=True, exist_ok=True)
    dspace = connect()
    merged_into = {}   # duplicado ya fusionado -> principal (para cadenas A<-B, B<-C)

    def resolve(x):
        while x in merged_into:
            x = merged_into[x]
        return x

    stats = Counter()
    with open(out / 'registro.csv', 'w', encoding='utf-8-sig', newline='') as log_handle, \
            open(out / 'copia.jsonl', 'a', encoding='utf-8') as backup:
        log = csv.writer(log_handle)
        log.writerow(['resultado', 'nivel', 'principal', 'principal_uuid', 'duplicado', 'duplicado_uuid', 'detalle'])
        for row in rows:
            if args.limite and stats['fusionadas'] >= args.limite:
                break
            main_, dup = resolve(row['principal_uuid']), resolve(row['duplicado_uuid'])
            names = (row['principal_nombre'], row['duplicado_nombre'])
            if main_ == dup:
                stats['ya unidas por otra pareja'] += 1
                continue
            if {main_, dup} & excluded:
                stats['omitidas: colección excluida'] += 1
                log.writerow(['omitida', row['nivel'], *names[:1], main_, names[1], dup, 'perfil de una colección excluida'])
                continue
            try:
                detail = merge(dspace, main_, dup, args.aplicar, backup, log)
                merged_into[dup] = main_
                stats['fusionadas'] += 1
                log.writerow(['fusionada' if args.aplicar else 'simulada', row['nivel'], names[0], main_, names[1], dup, detail])
            except (RuntimeError, SystemExit) as error:
                if f'HTTP 404 en GET /core/items/{dup}' in str(error):   # ya fusionado en una ejecución anterior
                    stats['ya fusionadas antes'] += 1
                    continue
                stats['no fusionadas'] += 1
                log.writerow(['error', row['nivel'], names[0], main_, names[1], dup, str(error)])
            log_handle.flush()
            if stats['fusionadas'] and stats['fusionadas'] % 25 == 0:
                print(f"  {stats['fusionadas']} fusionadas...", flush=True)
    lines = [f"{'APLICADO' if args.aplicar else 'SIMULACIÓN (nada cambiado)'} · niveles: {', '.join(sorted(levels))}",
             *(f'{k}: {v}' for k, v in sorted(stats.items())), f'Registro: {out}/registro.csv']
    (out / 'resumen.txt').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    print('\n'.join(lines))


if __name__ == '__main__':
    main()
