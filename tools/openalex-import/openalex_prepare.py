"""Prepara el CSV de importación de DSpace a partir de lo descargado de OpenAlex (paso 2 del plan).

No toca DSpace: lee `data/<PAIS>/` y escribe en `out/<PAIS>-<nombre>/`.

Uso:
    python openalex_prepare.py DO --pilot 150            # piloto repartido por años y tipos
    python openalex_prepare.py DO --all                  # todos los documentos del país

Genera:
    import.csv       CSV para el script `metadata-import` de DSpace (instituciones, personas y documentos, en ese orden)
    manifest.json    documentos elegidos y por qué
    summary.txt      cifras y resultado de las comprobaciones
    preview.md       algunos registros legibles para revisar a mano

Decisiones de conversión (ver README):
- Cada ítem lleva `dc.identifier.openalex`; las relaciones se escriben como `dc.identifier.openalex:<id de OpenAlex>`,
  que `metadata-import` resuelve contra ítems ya creados o filas anteriores del mismo CSV.
- Solo los autores afiliados a una institución del país se convierten en Persona; todos los autores quedan como texto
  en `dc.contributor.author`.
- Cada persona lleva en `dc.coverage.temporal` los años en que publicó (alimenta la línea de investigadores de la home).
- Los nombres se guardan completos en `person.familyName` (sin separar nombre y apellidos): en nombres hispanos con
  dos apellidos no se puede separar de forma fiable.
"""
import argparse
import csv
import gzip
import html
import json
import random
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

COUNTRY_NAMES = {
    'AG': 'Antigua and Barbuda', 'BS': 'Bahamas', 'BB': 'Barbados', 'CU': 'Cuba', 'DM': 'Dominica',
    'DO': 'Dominican Republic', 'GD': 'Grenada', 'HT': 'Haiti', 'JM': 'Jamaica', 'KN': 'Saint Kitts and Nevis',
    'LC': 'Saint Lucia', 'VC': 'Saint Vincent and the Grenadines', 'TT': 'Trinidad and Tobago',
}

# Tipos de OpenAlex -> valor de dc.type (los de la demo de DSpace usan "Journal Article", etc.)
TYPE_NAMES = {
    'article': 'Journal Article', 'preprint': 'Preprint', 'book-chapter': 'Book Chapter', 'book': 'Book',
    'dataset': 'Dataset', 'review': 'Review', 'editorial': 'Editorial', 'letter': 'Letter',
    'conference-paper': 'Conference Paper', 'conference-abstract': 'Conference Abstract',
    'dissertation': 'Thesis', 'report': 'Report', 'erratum': 'Erratum', 'retraction': 'Retraction',
    'peer-review': 'Peer Review', 'other': 'Other', 'reference-entry': 'Reference Entry',
    'supplementary-materials': 'Supplementary Materials', 'standard': 'Standard', 'grant': 'Grant',
    'paratext': 'Paratext', 'libguides': 'Library Guide',
}

MAX_AUTHORS_TEXT = 100       # autores que se guardan como texto en un documento
MAX_LINKED_AUTHORS = 100     # vínculos a Persona por documento
MAX_SUBJECTS = 10
SEPARATOR = '||'

OPENALEX_ID = re.compile(r'^https://openalex\.org/[A-Z]\d+$')
TAGS = re.compile(r'<[^>]+>')
SPACES = re.compile(r'\s+')


def clean(text):
    """Quita etiquetas HTML, entidades y saltos de línea de un texto de OpenAlex."""
    if not text:
        return ''
    return SPACES.sub(' ', html.unescape(TAGS.sub('', text))).strip()


def abstract_of(work):
    index = work.get('abstract_inverted_index')
    if not index:
        return ''
    words = {}
    for word, positions in index.items():
        for position in positions:
            words[position] = word
    return clean(' '.join(words[i] for i in sorted(words)))


def orcid_of(author):
    orcid = author.get('orcid') or ''
    return orcid.rsplit('/', 1)[-1] if orcid else ''


def name_key(text):
    """Nombre sin tildes, mayúsculas ni puntuación: detecta al mismo autor escrito de dos formas."""
    text = unicodedata.normalize('NFKD', text or '')
    text = ''.join(c for c in text if not unicodedata.combining(c))
    return SPACES.sub(' ', re.sub(r'[\W_]+', ' ', text.lower())).strip()


def author_aliases(works, known_orcids):
    """Id de autor -> id que lo representa: los ids de OpenAlex con el mismo ORCID son la misma persona.

    OpenAlex parte a veces a un investigador en varios perfiles. `known_orcids` (ORCID -> id) son las personas que ya
    están cargadas: si un perfil nuevo comparte ORCID con una de ellas, se usa la que ya existe.
    """
    representative = dict(known_orcids)
    alias = {}
    for work in works:
        for authorship in work.get('authorships') or []:
            author = authorship.get('author') or {}
            orcid = orcid_of(author)
            if author.get('id') and orcid:
                alias[author['id']] = representative.setdefault(orcid, author['id'])
    return alias


def read_works(path):
    with gzip.open(path, 'rt', encoding='utf-8') as handle:
        for line in handle:
            if line.strip():
                yield json.loads(line)


def has_abstract(work):
    return bool(work.get('abstract_inverted_index'))


def valid(work):
    return bool(clean(work.get('title'))) and bool(work.get('authorships'))


def pick_pilot(works, size, seed):
    """Piloto repartido por décadas y tipos, con algunos casos raros (sin resumen, datasets, preprints...)."""
    rng = random.Random(seed)
    pool = [w for w in works if valid(w)]
    reasons = {}

    def decade(work):
        year = work.get('publication_year') or 0
        return 'antes de 2000' if year < 2000 else f'{year // 10 * 10}s'

    def take(candidates, count, reason):
        candidates = [w for w in candidates if w['id'] not in reasons]
        for work in rng.sample(candidates, min(count, len(candidates))):
            reasons[work['id']] = reason

    typical = [w for w in pool if w['type'] == 'article' and has_abstract(w) and w.get('doi')]
    by_decade = defaultdict(list)
    for work in typical:
        by_decade[decade(work)].append(work)
    main = round(size * 0.67)
    for name, group in sorted(by_decade.items()):
        take(group, max(4, round(main * len(group) / max(len(typical), 1))), f'artículo típico ({name})')

    take([w for w in pool if w['type'] == 'article' and not has_abstract(w)], round(size * 0.10), 'artículo sin resumen')
    take([w for w in pool if w['type'] == 'preprint'], round(size * 0.07), 'preprint')
    take([w for w in pool if w['type'] == 'dataset'], round(size * 0.05), 'dataset')
    for type_name in ('editorial', 'review', 'book-chapter', 'conference-paper', 'letter', 'book'):
        take([w for w in pool if w['type'] == type_name], 2, f'otro tipo ({type_name})')
    # Ajuste al tamaño pedido: recortar el exceso de "artículo típico" o completar con más artículos típicos
    typical_ids = [i for i, r in reasons.items() if r.startswith('artículo típico')]
    while len(reasons) > size and typical_ids:
        reasons.pop(typical_ids.pop(rng.randrange(len(typical_ids))))
    if len(reasons) < size:
        take(typical, size - len(reasons), 'artículo típico (relleno)')
    chosen = {w['id']: w for w in pool if w['id'] in reasons}
    return [chosen[i] for i in sorted(chosen, key=lambda i: (chosen[i].get('publication_year') or 0, i))], reasons


def person_years(works, country, alias=None):
    """Años en los que publicó cada autor afiliado al país (id de autor -> lista ordenada de años).

    Se guardan en la ficha de la persona como `dc.coverage.temporal` para poder contar, con una consulta por año,
    cuántos investigadores publicaron ese año (el índice de DSpace no tiene otra forma de agrupar personas por año).
    """
    years = defaultdict(set)
    for work in works:
        year = work.get('publication_year')
        if not year:
            continue
        for authorship in work.get('authorships') or []:
            author = authorship.get('author') or {}
            if author.get('id') and any((i.get('country_code') or '').upper() == country for i in authorship.get('institutions') or []):
                years[(alias or {}).get(author['id'], author['id'])].add(year)
    return {author: sorted(values) for author, values in years.items()}


def build_records(works, institutions, country, alias=None):
    """Instituciones, personas y documentos en el orden en que se deben importar (cada uno solo referencia a los anteriores)."""
    inst_by_id = {i['id']: i for i in institutions}
    used_institutions = {}
    people = {}   # id de autor -> {name, orcid, institutions: {id: nombre}}
    publications = []
    skipped = Counter()
    alias = alias or {}

    for work in works:
        authors_text, linked, org_ids = [], [], []
        text_keys, linked_keys = set(), set()
        entries = []  # (nombre normalizado, nombre, ¿queda vinculado a una Persona?) en el orden de OpenAlex
        for authorship in work['authorships']:
            author = authorship.get('author') or {}
            name = clean(author.get('display_name'))
            key = name_key(name)
            entries.append([key, name, False])
            local = [i for i in (authorship.get('institutions') or []) if (i.get('country_code') or '').upper() == country]
            if not local or not author.get('id') or not name:
                continue
            known = [i for i in local if i['id'] in inst_by_id]
            if len(known) < len(local):
                skipped['institución del país que no está en institutions.json'] += len(local) - len(known)
            if not known:
                continue
            author_id = alias.get(author['id'], author['id'])
            person = people.setdefault(author_id, {'name': name, 'orcid': orcid_of(author), 'institutions': {}})
            for institution in known:
                person['institutions'][institution['id']] = institution['display_name']
                used_institutions[institution['id']] = inst_by_id[institution['id']]
                if institution['id'] not in org_ids:
                    org_ids.append(institution['id'])
            if author_id not in linked and key not in linked_keys and len(linked) < MAX_LINKED_AUTHORS:
                linked.append(author_id)
                linked_keys.add(key)
            if author_id in linked or key in linked_keys:
                entries[-1][2] = True
        # DSpace ya muestra a cada autor vinculado a una Persona (valor virtual de la relación): si además queda su nombre
        # como texto en dc.contributor.author, el autor sale dos veces. Por eso el texto solo lleva a los NO vinculados.
        # OpenAlex repite a veces al mismo autor (o lo parte en dos ids, o lo escribe con y sin tildes): se quitan repetidos.
        for key, name, is_linked in entries:
            if name and not is_linked and key not in linked_keys and key not in text_keys and len(authors_text) < MAX_AUTHORS_TEXT:
                authors_text.append(name)
                text_keys.add(key)
        publications.append({'work': work, 'authors_text': authors_text, 'linked': linked, 'orgs': org_ids})
    return used_institutions, people, publications, skipped


def subjects_of(work):
    values = []
    for topic in (work.get('topics') or [])[:3]:
        for level in ('field', 'subfield'):
            name = clean((topic.get(level) or {}).get('display_name'))
            if name and name.casefold() not in {v.casefold() for v in values}:
                values.append(name)
    for keyword in (work.get('keywords') or [])[:5]:
        name = clean(keyword.get('display_name'))
        if name and name.casefold() not in {v.casefold() for v in values}:
            values.append(name)
    return values[:MAX_SUBJECTS]


COLUMNS = [
    'id', 'collection', 'dspace.entity.type', 'dc.identifier.openalex',
    # Documento
    'dc.title', 'dc.contributor.author', 'dc.date.issued', 'dc.type', 'dc.identifier.doi', 'dc.description.abstract',
    'dc.language.iso', 'dc.publisher', 'dc.relation.ispartof', 'dc.subject',
    'relation.isAuthorOfPublication', 'relation.isOrgUnitOfPublication',
    # Persona
    'person.familyName', 'person.identifier.orcid', 'person.affiliation.name', 'relation.isOrgUnitOfPerson',
    'dc.coverage.temporal',
    # Institución
    'organization.legalName', 'organization.address.addressCountry', 'organization.address.addressLocality',
    'organization.identifier.ror', 'organization.url',
]
REF = 'dc.identifier.openalex:'


def build_rows(institutions, people, publications, country, collections, years_by_author):
    rows = []
    for institution in institutions.values():
        rows.append({
            'id': '+', 'collection': collections['OrgUnit'], 'dspace.entity.type': 'OrgUnit',
            'dc.identifier.openalex': institution['id'],
            'organization.legalName': clean(institution['display_name']),
            'organization.address.addressCountry': COUNTRY_NAMES.get(country, country),
            'organization.address.addressLocality': clean((institution.get('geo') or {}).get('city')),
            'organization.identifier.ror': institution.get('ror') or '',
            'organization.url': institution.get('homepage_url') or '',
        })
    for author_id, person in people.items():
        rows.append({
            'id': '+', 'collection': collections['Person'], 'dspace.entity.type': 'Person',
            'dc.identifier.openalex': author_id,
            'person.familyName': person['name'],
            'person.identifier.orcid': person['orcid'],
            'person.affiliation.name': next(iter(person['institutions'].values()), ''),
            'dc.coverage.temporal': SEPARATOR.join(str(y) for y in years_by_author.get(author_id, [])),
            'relation.isOrgUnitOfPerson': SEPARATOR.join(REF + i for i in person['institutions']),
        })
    for item in publications:
        work = item['work']
        source = ((work.get('primary_location') or {}).get('source')) or {}
        rows.append({
            'id': '+', 'collection': collections['Publication'], 'dspace.entity.type': 'Publication',
            'dc.identifier.openalex': work['id'],
            'dc.title': clean(work['title']),
            'dc.contributor.author': SEPARATOR.join(item['authors_text']),
            'dc.date.issued': work.get('publication_date') or (str(work['publication_year']) if work.get('publication_year') else ''),
            'dc.type': TYPE_NAMES.get(work.get('type'), (work.get('type') or '').replace('-', ' ').title()),
            'dc.identifier.doi': work.get('doi') or '',
            'dc.description.abstract': abstract_of(work),
            'dc.language.iso': work.get('language') or '',
            'dc.publisher': clean(source.get('host_organization_name')),
            'dc.relation.ispartof': clean(source.get('display_name')),
            'dc.subject': SEPARATOR.join(subjects_of(work)),
            'relation.isAuthorOfPublication': SEPARATOR.join(REF + a for a in item['linked']),
            'relation.isOrgUnitOfPublication': SEPARATOR.join(REF + o for o in item['orgs']),
        })
    # Cada fila lleva todas las columnas (vacías las que no aplican a su tipo)
    return [{**{column: '' for column in COLUMNS}, **row} for row in rows]


def write_rows(path, rows):
    with open(path, 'w', encoding='utf-8', newline='') as handle:
        # `dspace.entity.type` NO va en el CSV: DSpace lo pone solo a partir de la colección de destino, y si el CSV
        # también lo trae el ítem queda con el tipo duplicado y el indexador de búsqueda lo rechaza.
        csv_columns = [column for column in COLUMNS if column != 'dspace.entity.type']
        writer = csv.DictWriter(handle, fieldnames=csv_columns, extrasaction='ignore', quoting=csv.QUOTE_MINIMAL)
        writer.writeheader()
        writer.writerows(rows)


def write_csv(path, institutions, people, publications, country, collections, years_by_author):
    rows = build_rows(institutions, people, publications, country, collections, years_by_author)
    write_rows(path, rows)
    return rows


SECONDS_PER_ROW = 3.3  # medido con la carga en dos pasos: ~28 min por lote de 500 filas hacia el lote 18, subiendo ~1 min por lote
MAX_ROWS_PER_IMPORT = 1000  # `bulkedit.import.max.items` de DSpace


def split_batches(rows, batch_rows, excluded):
    """Parte las filas en lotes autocontenidos de como máximo `batch_rows` filas.

    Cada lote lleva sus documentos (los más recientes primero) y las personas que esos documentos necesitan y que aún
    no existen; el primer lote lleva además las instituciones. Un documento solo referencia personas e instituciones de
    su propio lote o de lotes anteriores (o ya existentes), que `metadata-import` resuelve en la base de datos.
    `excluded` son los identificadores de OpenAlex que ya están cargados: no se vuelven a crear.

    Un documento ya cargado por otro país (está en `excluded`) NO se duplica: se devuelve en `shared` para mapearlo a la
    colección Documentos de este país y enlazarle los autores e instituciones de este país (`dspace_load.py shared`). Las
    personas que esos documentos necesitan se crean en los lotes, a continuación de los documentos propios.
    Devuelve (lotes, compartidos).
    """
    orgs = [r for r in rows if r['dspace.entity.type'] == 'OrgUnit' and r['dc.identifier.openalex'] not in excluded]
    people = {r['dc.identifier.openalex']: r for r in rows if r['dspace.entity.type'] == 'Person'}
    all_docs = [r for r in rows if r['dspace.entity.type'] == 'Publication']
    docs = [r for r in all_docs if r['dc.identifier.openalex'] not in excluded]
    shared_docs = [r for r in all_docs if r['dc.identifier.openalex'] in excluded]
    docs.sort(key=lambda r: (r['dc.date.issued'], r['dc.identifier.openalex']), reverse=True)
    shared_docs.sort(key=lambda r: (r['dc.date.issued'], r['dc.identifier.openalex']), reverse=True)

    created = set(excluded)
    batches, current = [], list(orgs)

    def add(fresh, doc=None):
        nonlocal current
        extra = [doc] if doc else []
        # Tope duro: `metadata-import` rechaza más de MAX_ROWS_PER_IMPORT ítems por importación
        if current and len(current) + len(fresh) + len(extra) > batch_rows:
            batches.append(current)
            current = []
        current.extend(fresh)
        current.extend(extra)
        created.update(r['dc.identifier.openalex'] for r in fresh)

    for doc in docs:
        needed = [a[len(REF):] for a in doc['relation.isAuthorOfPublication'].split(SEPARATOR) if a]
        add([people[i] for i in needed if i not in created], doc)
    shared = []
    for doc in shared_docs:
        needed = [a[len(REF):] for a in doc['relation.isAuthorOfPublication'].split(SEPARATOR) if a]
        fresh = [people[i] for i in needed if i not in created]
        if fresh:
            add(fresh)
        shared.append({
            'dc.identifier.openalex': doc['dc.identifier.openalex'],
            'collection': doc['collection'],
            'relation.isAuthorOfPublication': doc['relation.isAuthorOfPublication'],
            'relation.isOrgUnitOfPublication': doc['relation.isOrgUnitOfPublication'],
            # Nombres de los autores que se enlazan: su texto en dc.contributor.author hay que quitarlo (ver dspace_load)
            'autores': SEPARATOR.join(people[i]['person.familyName'] for i in needed),
        })
    if current:
        batches.append(current)
    return batches, shared


SHARED_COLUMNS = ['dc.identifier.openalex', 'collection', 'relation.isAuthorOfPublication',
                  'relation.isOrgUnitOfPublication', 'autores']


def write_shared(directory, shared):
    """`compartidos.csv`: los documentos de este país que ya cargó otro (se mapean y enlazan después de cargar los lotes)."""
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / 'compartidos.csv'
    with open(path, 'w', encoding='utf-8', newline='') as handle:
        writer = csv.DictWriter(handle, fieldnames=SHARED_COLUMNS)
        writer.writeheader()
        writer.writerows(shared)


def write_batches(directory, batches):
    directory.mkdir(parents=True, exist_ok=True)
    for old in directory.glob('lote-*.csv'):
        old.unlink()
    lines = ['Lote | Filas | Docs | Personas | Instituciones | Años de los documentos | Tiempo estimado']
    for number, batch in enumerate(batches, start=1):
        write_rows(directory / f'lote-{number:02d}.csv', batch)
        kinds = Counter(r['dspace.entity.type'] for r in batch)
        years = sorted(int(r['dc.date.issued'][:4]) for r in batch if r['dspace.entity.type'] == 'Publication' and r['dc.date.issued'])
        minutes = len(batch) * SECONDS_PER_ROW / 60
        lines.append(f'{number:>4} | {len(batch):>5} | {kinds["Publication"]:>4} | {kinds["Person"]:>8} | {kinds["OrgUnit"]:>13} | '
                     f'{f"{years[0]}-{years[-1]}" if years else "(solo personas)"} | ~{minutes:.0f} min')
    total_rows = sum(len(b) for b in batches)
    lines.append(f'Total: {total_rows} filas en {len(batches)} lotes, ~{total_rows * SECONDS_PER_ROW / 3600:.1f} h en total')
    (directory / 'plan.txt').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    return lines


def check(rows, known=()):
    """Comprobaciones previas a cargar: duplicados, referencias que no se resuelven, campos vacíos."""
    problems = []
    seen, ids_in_order = set(), set(known)
    for number, row in enumerate(rows, start=2):
        openalex = row['dc.identifier.openalex']
        if not OPENALEX_ID.match(openalex):
            problems.append(f'fila {number}: identificador de OpenAlex no válido: {openalex!r}')
        if openalex in seen:
            problems.append(f'fila {number}: identificador repetido: {openalex}')
        seen.add(openalex)
        entity = row['dspace.entity.type']
        required = {'OrgUnit': 'organization.legalName', 'Person': 'person.familyName', 'Publication': 'dc.title'}[entity]
        if not row[required]:
            problems.append(f'fila {number} ({entity}): falta {required}')
        for column in ('relation.isOrgUnitOfPerson', 'relation.isAuthorOfPublication', 'relation.isOrgUnitOfPublication'):
            for reference in filter(None, row[column].split(SEPARATOR)):
                target = reference[len(REF):]
                if target not in ids_in_order:
                    problems.append(f'fila {number}: {column} apunta a {target}, que no está en una fila anterior')
        if entity == 'Person' and not row['dc.coverage.temporal']:
            problems.append(f'fila {number} (Person): sin años de publicación')
        ids_in_order.add(openalex)
        for column, value in row.items():
            if value and ('\n' in value or '\r' in value):
                problems.append(f'fila {number}: salto de línea en {column}')
    return problems


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('country')
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--pilot', type=int, metavar='N', help='Número de documentos del piloto')
    mode.add_argument('--all', action='store_true', help='Todos los documentos descargados')
    parser.add_argument('--seed', type=int, default=42)
    parser.add_argument('--batch-rows', type=int, default=0, metavar='N',
                        help='Con --all: parte la carga en lotes de unas N filas en out/<PAIS>-all/lotes/')
    parser.add_argument('--exclude-csv', action='append', default=[],
                        help='CSV ya cargado (p. ej. el del piloto): sus ítems no se vuelven a crear. Se puede repetir')
    parser.add_argument('--collections', default=None,
                        help='JSON con los UUID de las colecciones {"Publication":..., "Person":..., "OrgUnit":...}')
    parser.add_argument('--data-dir', default=str(Path(__file__).parent / 'data'))
    parser.add_argument('--out-dir', default=str(Path(__file__).parent / 'out'))
    args = parser.parse_args()

    country = args.country.upper()
    data = Path(args.data_dir) / country
    institutions = json.loads((data / 'institutions.json').read_text(encoding='utf-8'))
    works = list(read_works(data / 'works.jsonl.gz'))
    print(f'{len(works)} documentos descargados, {len(institutions)} instituciones')

    name = f'{country}-pilot{args.pilot}' if args.pilot else f'{country}-all'
    out = Path(args.out_dir) / name
    out.mkdir(parents=True, exist_ok=True)

    if args.pilot:
        chosen, reasons = pick_pilot(works, args.pilot, args.seed)
    else:
        chosen = [w for w in works if valid(w)]
        reasons = {w['id']: 'todos' for w in chosen}

    collections = json.loads(Path(args.collections).read_text()) if args.collections else {
        'Publication': '@@Publication@@', 'Person': '@@Person@@', 'OrgUnit': '@@OrgUnit@@'}
    excluded, known_orcids = set(), {}
    for path in args.exclude_csv:
        with open(path, encoding='utf-8', newline='') as handle:
            for row in csv.DictReader(handle):
                excluded.add(row['dc.identifier.openalex'])
                if row['person.identifier.orcid']:
                    known_orcids[row['person.identifier.orcid']] = row['dc.identifier.openalex']
    alias = author_aliases(works, known_orcids)
    used, people, publications, skipped = build_records(chosen, institutions, country, alias)
    # Los años de cada persona salen de TODOS los documentos descargados, no solo de los elegidos para este CSV
    rows = write_csv(out / 'import.csv', used, people, publications, country, collections, person_years(works, country, alias))
    problems = check(rows)
    batch_lines = []
    if args.batch_rows > MAX_ROWS_PER_IMPORT:
        raise SystemExit(f'--batch-rows no puede pasar de {MAX_ROWS_PER_IMPORT}: DSpace rechaza importaciones más grandes')
    if args.batch_rows:
        batches, shared = split_batches(rows, args.batch_rows, excluded)
        batch_lines = write_batches(out / 'lotes', batches)
        write_shared(out / 'lotes', shared)
        batch_lines.append(f'Documentos compartidos con países ya cargados (se mapean, no se duplican): {len(shared)}')
        # Cada lote se comprueba por separado: sus referencias deben resolverse con filas anteriores del lote o ítems ya existentes
        known = set(excluded)
        for number, batch in enumerate(batches, start=1):
            batch_problems = check(batch, known)
            problems.extend(f'lote {number}: {p}' for p in batch_problems)
            known.update(r['dc.identifier.openalex'] for r in batch)
        # Los compartidos se enlazan cuando ya está cargado todo lo anterior: sus referencias deben existir entonces
        for row in shared:
            for column in ('relation.isAuthorOfPublication', 'relation.isOrgUnitOfPublication'):
                for reference in filter(None, row[column].split(SEPARATOR)):
                    if reference[len(REF):] not in known:
                        problems.append(f'compartido {row["dc.identifier.openalex"]}: {column} apunta a {reference[len(REF):]}, que no se crea')

    (out / 'manifest.json').write_text(json.dumps([
        {'id': w['id'], 'title': clean(w['title']), 'year': w.get('publication_year'), 'type': w.get('type'), 'why': reasons[w['id']]}
        for w in chosen], ensure_ascii=False, indent=1), encoding='utf-8')

    by_type = Counter(w.get('type') for w in chosen)
    by_decade = Counter((w.get('publication_year') or 0) // 10 * 10 for w in chosen)
    linked = sum(len(p['linked']) for p in publications)
    lines = [
        f'Origen: {data}',
        f'Documentos elegidos: {len(chosen)} de {len(works)} descargados',
        f'Instituciones a crear: {len(used)} (de {len(institutions)} del país)',
        f'Personas a crear: {len(people)} (con ORCID: {sum(1 for p in people.values() if p["orcid"])})',
        f'Filas del CSV: {len(rows)}  (= {len(used)} + {len(people)} + {len(publications)})',
        f'Vínculos documento-autor: {linked}; documento-institución: {sum(len(p["orgs"]) for p in publications)}; '
        f'persona-institución: {sum(len(p["institutions"]) for p in people.values())}',
        f'Con resumen: {sum(1 for w in chosen if has_abstract(w))}; con DOI: {sum(1 for w in chosen if w.get("doi"))}; '
        f'con revista: {sum(1 for p in publications if (p["work"].get("primary_location") or {}).get("source"))}',
        'Por tipo: ' + ', '.join(f'{k} {v}' for k, v in by_type.most_common()),
        'Por década: ' + ', '.join(f'{k} {v}' for k, v in sorted(by_decade.items())),
    ]
    if skipped:
        lines.append('Omitido: ' + '; '.join(f'{k}: {v}' for k, v in skipped.items()))
    lines.extend(batch_lines)
    lines.append('Comprobaciones: ' + ('TODO CORRECTO' if not problems else f'{len(problems)} PROBLEMAS'))
    lines.extend('  - ' + p for p in problems[:30])
    (out / 'summary.txt').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    print('\n'.join(lines))

    preview = ['# Vista previa (primeros registros de cada tipo)\n']
    for entity in ('OrgUnit', 'Person', 'Publication'):
        for row in [r for r in rows if r['dspace.entity.type'] == entity][:3]:
            preview.append(f'## {entity}')
            preview.extend(f'- **{k}**: {str(v)[:300]}' for k, v in row.items() if v)
            preview.append('')
    (out / 'preview.md').write_text('\n'.join(preview), encoding='utf-8')
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
