"""Detecta perfiles (Person) duplicados en OSCRIS y propone fusiones con su justificación. SOLO LECTURA.

OpenAlex parte a veces a un investigador en varios perfiles (nombre escrito de otra forma, sin ORCID, etc.). Este script
busca parejas de perfiles con nombres compatibles y reúne pruebas de que son la misma persona:

  Decisivas (fusión automática):
    - mismo ORCID en los dos perfiles;
    - el registro público de ORCID de uno incluye el DOI de algún documento del otro.
  Puntuación (revisión humana):
    - coautores en común (la mejor señal después de ORCID: dos homónimos casi nunca comparten colaboradores);
    - misma institución, y años de publicación que coinciden o son contiguos;
    - misma temática (campos, subcampos y palabras clave de OpenAlex guardados en dc.subject);
    - nombre idéntico (suma) o solo compatible, p. ej. "M. Pérez" / "Manuel Pérez García" (no suma).
  Vetos (nunca se fusionan):
    - ORCID distintos;
    - los dos firman el mismo documento;
    - temática totalmente distinta, o el ORCID de uno no incluye ningún DOI del otro teniendo ambos DOI suficientes.

Salida en out/duplicados-<fecha>/ (no toca DSpace):
    propuestas.csv   una fila por pareja: nivel, puntuación, perfil principal, duplicado y justificación
    no_personas.csv  perfiles que parecen no ser personas ("Comité editorial", "Anónimo"...)
    resumen.txt      cifras
    orcid-cache/     (en out/) respuestas de la API pública de ORCID, para no repetir consultas

Uso (en el servidor, dentro del contenedor de carga):
    docker exec carga python -X utf8 perfiles_duplicados.py [--sin-orcid] [--max-orcid N]
"""
import argparse
import csv
import json
import math
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from dspace_load import psql_argv  # noqa: E402
from openalex_prepare import name_key  # noqa: E402

SITE = 'https://oscris.oscaribbean.org'
ORCID_API = 'https://pub.orcid.org/v3.0'
USER_AGENT = 'OSCRIS-dedup/0.1 (+https://oscris.oscaribbean.org)'
PARTICLES = {'de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'do', 'dos', 'das', 'van', 'von', 'der', 'di', 'le'}
MAX_BLOCK = 3000  # bloques más grandes (p. ej. "j rodriguez") se recortan: demasiadas parejas sin señal
NOT_PERSON = re.compile(
    r'\b(comite|committee|editorial|editors?|editores|redaccion|anonym\w*|anonimo|colectivo|consejo|collaboration|'
    r'consortium|consorcio|et al|varios autores|sin autor|unknown|desconocido|board|staff|team|equipo|grupo|group|'
    r'sociedad|society|asociacion|association|universidad|university|hospital|ministerio|ministry|instituto|institute|'
    r'centro|center|centre|facultad|faculty|departamento|department|organizacion|organization|revista|journal)\b')


def copy_rows(query):
    """Filas de una consulta (COPY ... CSV), leídas en streaming para no cargar todo el texto en memoria."""
    process = subprocess.Popen(psql_argv('-q', '-c', f'copy ({query}) to stdout with csv'),
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding='utf-8', newline='')
    yield from csv.reader(process.stdout)
    if process.wait() != 0:
        raise SystemExit(f'Error consultando la base de datos: {process.stderr.read()[:300]}')


FIELDS = """(select f.metadata_field_id id, s.short_id || '.' || f.element || coalesce('.' || f.qualifier, '') n
            from metadatafieldregistry f join metadataschemaregistry s using (metadata_schema_id))"""


def items_of(entity):
    return (f"select mv.dspace_object_id from metadatavalue mv join {FIELDS} f on f.id = mv.metadata_field_id "
            f"join item i on i.uuid = mv.dspace_object_id where f.n = 'dspace.entity.type' and mv.text_value = '{entity}' "
            f"and i.in_archive and not i.withdrawn")


def metadata(entity, fields):
    names = ', '.join(f"'{n}'" for n in fields)
    return copy_rows(f"select mv.dspace_object_id, f.n, mv.text_value from metadatavalue mv join {FIELDS} f "
                     f"on f.id = mv.metadata_field_id where f.n in ({names}) and mv.dspace_object_id in ({items_of(entity)}) "
                     f"order by mv.dspace_object_id, f.n, mv.place")


def load():
    print('Leyendo perfiles...', flush=True)
    people = {}
    for uuid, field, value in metadata('Person', ['person.familyName', 'person.identifier.orcid', 'dc.identifier.openalex',
                                                  'dc.coverage.temporal']):
        p = people.setdefault(uuid, {'name': '', 'orcid': '', 'openalex': '', 'years': set(), 'pubs': set(), 'orgs': set()})
        if field == 'person.familyName' and not p['name']:
            p['name'] = value.strip()
        elif field == 'person.identifier.orcid' and value.strip():
            p['orcid'] = value.strip().rsplit('/', 1)[-1].upper()
        elif field == 'dc.identifier.openalex':
            p['openalex'] = value.strip()
        elif field == 'dc.coverage.temporal' and value.strip().isdigit():
            p['years'].add(int(value))
    print(f'  {len(people)} perfiles', flush=True)

    print('Leyendo documentos (DOI y temática)...', flush=True)
    pubs = defaultdict(lambda: {'doi': '', 'subjects': []})
    for uuid, field, value in metadata('Publication', ['dc.identifier.doi', 'dc.subject']):
        if field == 'dc.identifier.doi':
            pubs[uuid]['doi'] = normalize_doi(value)
        else:
            pubs[uuid]['subjects'].append(value.strip().lower())
    print(f'  {len(pubs)} documentos con DOI o temática', flush=True)

    print('Leyendo instituciones...', flush=True)
    org_names = {uuid: value for uuid, _, value in metadata('OrgUnit', ['organization.legalName'])}

    print('Leyendo relaciones autor-documento y persona-institución...', flush=True)
    authors_of = defaultdict(set)
    for left, kind, right in copy_rows(
            "select r.left_id, t.leftward_type, r.right_id from relationship r join relationship_type t on t.id = r.type_id "
            "where t.leftward_type in ('isAuthorOfPublication', 'isOrgUnitOfPerson', 'isPersonOfOrgUnit')"):
        if kind == 'isAuthorOfPublication' and right in people:
            people[right]['pubs'].add(left)
            authors_of[left].add(right)
        elif kind != 'isAuthorOfPublication':
            person, org = (left, right) if left in people else (right, left)
            if person in people:
                people[person]['orgs'].add(org)
    for p in people.values():
        p['coauthors'] = set().union(*(authors_of[d] for d in p['pubs'])) if p['pubs'] else set()
        p['dois'] = {pubs[d]['doi'] for d in p['pubs'] if pubs.get(d, {}).get('doi')}
        p['topics'] = Counter(s for d in p['pubs'] for s in pubs[d]['subjects']) if p['pubs'] else Counter()
    return people, org_names


def normalize_doi(value):
    value = (value or '').strip().lower()
    return re.sub(r'^(https?://(dx\.)?doi\.org/|doi:)', '', value)


def tokens(name):
    return [t for t in name_key(name).split() if t not in PARTICLES]


def first_compatible(a, b):
    return a == b or (len(a) == 1 and b.startswith(a)) or (len(b) == 1 and a.startswith(b))


def name_match(a, b):
    """'exacto', 'compatible' o None. A y B son listas de palabras (nombre primero, como las escribe OpenAlex)."""
    if len(a) < 2 or len(b) < 2:
        return None
    if a == b:
        return 'exacto'
    if not first_compatible(a[0], b[0]):
        return None
    short, long_ = sorted((a[1:], b[1:]), key=len)
    anchored = False
    for t in short:
        if len(t) == 1:
            if not any(u.startswith(t) for u in long_):
                return None
        elif t in long_:
            anchored = True
        else:
            return None
    return 'compatible' if anchored else None


def cosine(a, b):
    common = set(a) & set(b)
    if not common:
        return 0.0
    dot = sum(a[k] * b[k] for k in common)
    return dot / (math.sqrt(sum(v * v for v in a.values())) * math.sqrt(sum(v * v for v in b.values())))


def year_gap(a, b):
    if not a or not b:
        return None
    if a & b:
        return 0
    return min(abs(x - y) for x in a for y in b)


def candidate_pairs(people):
    blocks = defaultdict(list)
    toks = {}
    for uuid, p in people.items():
        t = tokens(p['name'])
        toks[uuid] = t
        if len(t) >= 2:
            for surname in {w for w in t[1:] if len(w) > 1}:
                blocks[(t[0][0], surname)].append(uuid)
    seen = set()  # solo parejas compatibles (guardar todas las comparadas agotaría la memoria)
    for members in blocks.values():
        for group, extra in sub_blocks(members, toks):
            for i, a in enumerate(group):
                for b in group[i + 1:] + extra:
                    key = (a, b) if a < b else (b, a)
                    if a == b or key in seen:
                        continue
                    match = name_match(toks[a], toks[b])
                    if match:
                        seen.add(key)
                        yield key[0], key[1], match


def sub_blocks(members, toks):
    """Bloques grandes ("j rodriguez"): se comparan solo los del mismo nombre de pila; los que solo tienen la inicial
    se comparan con todos. Devuelve (grupo, extra): parejas dentro del grupo y de cada uno del grupo con `extra`."""
    if len(members) <= 200:
        return [(members, [])]
    by_first, initials = defaultdict(list), []
    for m in members:
        (initials if len(toks[m][0]) == 1 else by_first[toks[m][0]]).append(m)
    result = [(group[:MAX_BLOCK], []) for group in by_first.values()]
    if initials:
        result.append((initials[:MAX_BLOCK], [m for g in by_first.values() for m in g][:MAX_BLOCK]))
    return result


def score_pair(a, b, match, org_names):
    """Puntuación, motivos (a favor y en contra) y veto. Los perfiles a y b son dicts de load()."""
    reasons, score = [], 0
    if a['orcid'] and b['orcid']:
        if a['orcid'] == b['orcid']:
            return 100, ['mismo ORCID ' + a['orcid']], 'decisiva'
        return 0, [f"ORCID distintos ({a['orcid']} / {b['orcid']})"], 'veto'
    if a['pubs'] & b['pubs']:
        return 0, ['firman juntos el mismo documento'], 'veto'
    if match == 'exacto':
        score += 15
        reasons.append('nombre idéntico')
    else:
        score += 5
        reasons.append('variante de nombre')
    shared_co = len((a['coauthors'] & b['coauthors']) - {None})
    if shared_co:
        score += 25 if shared_co == 1 else 40 if shared_co == 2 else 55
        reasons.append(f'{shared_co} coautor(es) en común')
    shared_orgs = a['orgs'] & b['orgs']
    if shared_orgs:
        score += 25
        names = sorted(org_names.get(o, o) for o in shared_orgs)
        reasons.append('misma institución: ' + '; '.join(names[:2]) + ('…' if len(names) > 2 else ''))
    elif a['orgs'] and b['orgs']:
        score -= 10
        reasons.append('instituciones distintas')
    gap = year_gap(a['years'], b['years'])
    if gap is not None:
        span = f"{min(a['years'] | b['years'])}–{max(a['years'] | b['years'])}"
        if gap <= 3:
            score += 5
            reasons.append(f'años coincidentes o contiguos ({span})')
        elif gap > 15:
            score -= 10
            reasons.append(f'{gap} años de separación')
    if a['topics'] and b['topics']:
        sim = cosine(a['topics'], b['topics'])
        top = [k for k, _ in (a['topics'] + b['topics']).most_common(2)]
        if sim >= 0.5:
            score += 20
            reasons.append(f'misma temática ({", ".join(top)}; similitud {sim:.2f})')
        elif sim >= 0.25:
            score += 10
            reasons.append(f'temática parecida (similitud {sim:.2f})')
        elif sim < 0.05 and sum(a['topics'].values()) >= 6 and sum(b['topics'].values()) >= 6:
            score -= 25
            reasons.append(f'temática distinta (similitud {sim:.2f})')
    return score, reasons, None


# ---------------------------------------------------------------- ORCID

def orcid_record(orcid, cache_dir):
    path = cache_dir / f'{orcid}.json'
    if path.exists():
        return json.loads(path.read_text(encoding='utf-8'))
    record = {'dois': [], 'name': '', 'other_names': []}
    for attempt in range(4):
        try:
            works = fetch_json(f'{ORCID_API}/{orcid}/works')
            for group in works.get('group') or []:
                for ext in ((group.get('external-ids') or {}).get('external-id') or []):
                    if (ext.get('external-id-type') or '').lower() == 'doi' and ext.get('external-id-value'):
                        record['dois'].append(normalize_doi(ext['external-id-value']))
            person = fetch_json(f'{ORCID_API}/{orcid}/person')
            name = person.get('name') or {}
            given = ((name.get('given-names') or {}).get('value') or '').strip()
            family = ((name.get('family-name') or {}).get('value') or '').strip()
            record['name'] = f'{given} {family}'.strip()
            record['other_names'] = [o.get('content') for o in ((person.get('other-names') or {}).get('other-name') or [])
                                     if o.get('content')]
            record.pop('error', None)
            break
        except urllib.error.HTTPError as error:
            if error.code == 404:
                record['error'] = 'ORCID no encontrado'
                break
            if error.code in (429, 503):
                time.sleep(5 * (attempt + 1))
                continue
            record['error'] = f'HTTP {error.code}'
            break
        except (urllib.error.URLError, OSError, ValueError) as error:
            time.sleep(3)
            record['error'] = str(error)[:100]
    path.write_text(json.dumps(record, ensure_ascii=False), encoding='utf-8')
    return record


def fetch_json(url):
    request = urllib.request.Request(url, headers={'Accept': 'application/json', 'User-Agent': USER_AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


# ---------------------------------------------------------------- principal

class Groups:
    def __init__(self):
        self.parent = {}

    def find(self, x):
        self.parent.setdefault(x, x)
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a, b):
        self.parent[self.find(a)] = self.find(b)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--sin-orcid', action='store_true', help='No consultar la API de ORCID (solo caché)')
    parser.add_argument('--max-orcid', type=int, default=20000, help='Máximo de ORCID a consultar')
    parser.add_argument('--min-score', type=int, default=45, help='Puntuación mínima para proponer revisión')
    args = parser.parse_args()

    people, org_names = load()
    out = HERE / 'out' / f"duplicados-{datetime.now():%Y%m%d-%H%M}"
    out.mkdir(parents=True, exist_ok=True)
    cache_dir = HERE / 'out' / 'orcid-cache'
    cache_dir.mkdir(parents=True, exist_ok=True)

    print('Buscando parejas con nombres compatibles...', flush=True)
    stats = Counter()
    pairs = []
    for a, b, match in candidate_pairs(people):
        stats['parejas con nombre compatible'] += 1
        score, reasons, verdict = score_pair(people[a], people[b], match, org_names)
        if verdict == 'veto':
            stats['vetadas: ' + reasons[0].split(' (')[0]] += 1
            continue
        if verdict == 'decisiva' or score >= args.min_score - 25:  # margen: ORCID aún puede subirlas
            pairs.append([a, b, match, score, reasons, verdict])
    print(f'  {stats["parejas con nombre compatible"]} parejas; {len(pairs)} con alguna señal', flush=True)

    # Verificación con ORCID: parejas donde solo uno de los dos tiene ORCID
    wanted = sorted({people[x]['orcid'] for a, b, _, score, _, v in pairs if v is None and score >= args.min_score - 25
                     for x in (a, b) if people[x]['orcid']})
    if args.sin_orcid:
        wanted = [o for o in wanted if (cache_dir / f'{o}.json').exists()]
    wanted = wanted[:args.max_orcid]
    print(f'Consultando {len(wanted)} registros públicos de ORCID...', flush=True)
    records = {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for n, (orcid, record) in enumerate(zip(wanted, pool.map(lambda o: orcid_record(o, cache_dir), wanted)), 1):
            records[orcid] = record
            if n % 500 == 0:
                print(f'  {n}/{len(wanted)}', flush=True)

    rows = []
    groups = Groups()
    for pair in pairs:
        a, b, match, score, reasons, verdict = pair
        with_orcid = next((x for x in (a, b) if people[x]['orcid']), None)
        if verdict is None and with_orcid:
            other = b if with_orcid == a else a
            record = records.get(people[with_orcid]['orcid'])
            if record and not record.get('error'):
                hits = people[other]['dois'] & set(record['dois'])
                if hits:
                    verdict, score = 'decisiva', 100
                    reasons.insert(0, f'el ORCID {people[with_orcid]["orcid"]} incluye {len(hits)} DOI del otro perfil '
                                      f'(p. ej. {sorted(hits)[0]})')
                elif len(record['dois']) >= 5 and len(people[other]['dois']) >= 2:
                    score -= 30
                    reasons.append(f'el ORCID {people[with_orcid]["orcid"]} ({len(record["dois"])} DOI) no incluye '
                                   f'ninguno de los {len(people[other]["dois"])} DOI del otro perfil')
        level = verdict or ('alta' if score >= 70 else 'media' if score >= args.min_score else None)
        if not level:
            continue
        stats[f'nivel {level}'] += 1
        if level in ('decisiva', 'alta'):
            groups.union(a, b)
        rows.append((level, score, a, b, reasons))

    # Principal de cada pareja: el que tiene ORCID; si no, el de más documentos
    def rank(x):
        return (bool(people[x]['orcid']), len(people[x]['pubs']), x)

    # Grupos con dos ORCID distintos: no se fusionan automáticamente
    orcids_in = defaultdict(set)
    for x in groups.parent:
        if people[x]['orcid']:
            orcids_in[groups.find(x)].add(people[x]['orcid'])
    group_ids = {}
    order = {'decisiva': 0, 'alta': 1, 'media': 2}
    rows.sort(key=lambda r: (order[r[0]], -r[1]))
    with open(out / 'propuestas.csv', 'w', encoding='utf-8-sig', newline='') as handle:
        writer = csv.writer(handle)
        writer.writerow(['grupo', 'nivel', 'puntuacion', 'aprobar (si/no)',
                         'principal_nombre', 'principal_orcid', 'principal_docs', 'principal_url',
                         'duplicado_nombre', 'duplicado_orcid', 'duplicado_docs', 'duplicado_url',
                         'nombre_oficial_orcid', 'justificacion', 'principal_uuid', 'duplicado_uuid'])
        for level, score, a, b, reasons in rows:
            main_, dup = sorted((a, b), key=rank, reverse=True)
            root = groups.find(a) if level != 'media' else None
            if root and len(orcids_in[root]) > 1:
                level = 'conflicto (grupo con varios ORCID)'
                stats['parejas en grupos con conflicto de ORCID'] += 1
            group = group_ids.setdefault(root, len(group_ids) + 1) if root else ''
            official = records.get(people[main_]['orcid'], {}).get('name', '')
            pm, pd = people[main_], people[dup]
            writer.writerow([group, level, score, 'si' if level == 'decisiva' else '',
                             pm['name'], pm['orcid'], len(pm['pubs']), f'{SITE}/entities/person/{main_}',
                             pd['name'], pd['orcid'], len(pd['pubs']), f'{SITE}/entities/person/{dup}',
                             official, ' · '.join(reasons), main_, dup])

    with open(out / 'no_personas.csv', 'w', encoding='utf-8-sig', newline='') as handle:
        writer = csv.writer(handle)
        writer.writerow(['nombre', 'documentos', 'url', 'uuid'])
        for uuid, p in sorted(people.items(), key=lambda kv: -len(kv[1]['pubs'])):
            if NOT_PERSON.search(name_key(p['name'])) and not p['orcid']:
                stats['posibles no-personas'] += 1
                writer.writerow([p['name'], len(p['pubs']), f'{SITE}/entities/person/{uuid}', uuid])

    stats['perfiles que se fusionarían (decisiva + alta, sin conflicto)'] = sum(
        1 for x in groups.parent if groups.find(x) != x and len(orcids_in[groups.find(x)]) <= 1)
    summary = [f'Perfiles analizados: {len(people)}', f'ORCID consultados: {len(records)}', '']
    summary += [f'{k}: {v}' for k, v in sorted(stats.items())]
    summary += ['', 'Niveles: decisiva = fusión automática; alta = revisión rápida; media = revisión; '
                'conflicto = el grupo une perfiles con ORCID distintos (revisar a mano).',
                'Nada se ha modificado en DSpace.']
    (out / 'resumen.txt').write_text('\n'.join(summary) + '\n', encoding='utf-8')
    print('\n'.join(summary))
    print(f'Resultados en {out}')


if __name__ == '__main__':
    main()
