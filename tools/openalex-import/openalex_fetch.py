"""Descarga de OpenAlex a archivos locales (paso 1 del plan de importación).

Solo lee de la API de OpenAlex y escribe en la carpeta `data/<PAIS>/`; no toca DSpace.

Uso:
    python openalex_fetch.py DO            # documentos e instituciones de República Dominicana
    python openalex_fetch.py DO --api-key XXXX

La descarga de documentos se puede interrumpir y reanudar: los años ya descargados se guardan en `state.json`.
Un "documento de un país" es un documento con al menos un autor afiliado a una institución de ese país.
"""
import argparse
import datetime
import gzip
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

BASE = 'https://api.openalex.org'
# El paginado normal (`page=`) llega como máximo a 10.000 resultados por consulta: lo que pase de ahí se parte por meses
MAX_PER_QUERY = 9000
USER_AGENT = 'oscris-openalex-import/1.0'

WORK_FIELDS = ','.join([
    'id', 'doi', 'title', 'publication_year', 'publication_date', 'type', 'language',
    'authorships', 'primary_location', 'open_access', 'abstract_inverted_index', 'topics', 'keywords',
])
INSTITUTION_FIELDS = ','.join([
    'id', 'display_name', 'display_name_alternatives', 'ror', 'country_code', 'geo', 'type', 'homepage_url',
])


def get(path, params, api_key=None, retries=6):
    """GET con reintentos y espera creciente ante límites de uso o errores del servidor."""
    if api_key:
        params = {**params, 'api_key': api_key}
    url = f'{BASE}/{path}?{urllib.parse.urlencode(params, safe=":*,|")}'
    delay = 5
    for attempt in range(retries):
        try:
            request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
            with urllib.request.urlopen(request, timeout=120) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            body = error.read()[:300].decode('utf-8', 'replace')
            if error.code in (429, 500, 502, 503, 504) and attempt < retries - 1:
                print(f'  HTTP {error.code}, reintento en {delay}s: {body}', flush=True)
                time.sleep(delay)
                delay *= 2
                continue
            raise SystemExit(f'HTTP {error.code} en {url}\n{body}')
        except (urllib.error.URLError, TimeoutError) as error:
            if attempt < retries - 1:
                print(f'  Error de red ({error}), reintento en {delay}s', flush=True)
                time.sleep(delay)
                delay *= 2
                continue
            raise
    raise SystemExit('Sin respuesta de OpenAlex')


def fetch_institutions(country, out_dir, api_key):
    target = out_dir / 'institutions.json'
    if target.exists():
        print(f'Instituciones: ya descargadas ({target.name})')
        return
    results, cursor = [], '*'
    while cursor:
        page = get('institutions', {
            'filter': f'country_code:{country}', 'per-page': 200, 'cursor': cursor, 'select': INSTITUTION_FIELDS,
        }, api_key)
        results.extend(page['results'])
        cursor = page['meta'].get('next_cursor') if page['results'] else None
    target.write_text(json.dumps(results, ensure_ascii=False), encoding='utf-8')
    print(f'Instituciones: {len(results)} guardadas')


def download(works_file, work_filter, expected, api_key):
    """Descarga con paginado normal los documentos que cumplen el filtro y los añade al archivo. Devuelve cuántos."""
    page_number, got = 1, 0
    while got < expected:
        page = get('works', {'filter': work_filter, 'per-page': 200, 'page': page_number, 'select': WORK_FIELDS}, api_key)
        if not page['results']:
            break
        with gzip.open(works_file, 'at', encoding='utf-8') as handle:
            for work in page['results']:
                handle.write(json.dumps(work, ensure_ascii=False) + '\n')
        got += len(page['results'])
        page_number += 1
        time.sleep(0.2)
    return got


def fetch_works(country, out_dir, api_key):
    """Descarga los documentos año a año con paginado normal (`page=`), que no exige clave de API.

    El paginado por cursor sí la exige a partir de la segunda página, y el paginado normal solo llega a 10.000
    resultados por consulta; por eso se corta por año de publicación y, si un año pasa de MAX_PER_QUERY (Cuba), por meses.
    """
    state_file = out_dir / 'state.json'
    works_file = out_dir / 'works.jsonl.gz'
    state = json.loads(state_file.read_text()) if state_file.exists() else {}
    if state.get('mode') != 'by-year':
        state = {'mode': 'by-year', 'done_years': [], 'count': 0}
        if works_file.exists():
            works_file.unlink()

    groups = get('works', {'filter': f'institutions.country_code:{country}', 'group_by': 'publication_year'}, api_key)
    per_year = {int(g['key']): g['count'] for g in groups['group_by']}
    # group_by devuelve como máximo 200 grupos: de sobra para los años con datos de un país
    declared = sum(per_year.values())
    started = time.time()
    for year in sorted(per_year):
        if year in state['done_years']:
            continue
        if per_year[year] > MAX_PER_QUERY:
            # Un año con más documentos de los que el paginado normal puede dar se descarga por meses
            got = 0
            for month in range(1, 13):
                label = f'{year}-{month:02d}'
                if label in state.setdefault('done_months', []):
                    continue
                last = (datetime.date(year + (month == 12), month % 12 + 1, 1) - datetime.timedelta(days=1)).day
                date_filter = f'institutions.country_code:{country},from_publication_date:{label}-01,to_publication_date:{label}-{last:02d}'
                expected = get('works', {'filter': date_filter, 'per-page': 1, 'select': 'id'}, api_key)['meta']['count']
                if expected > MAX_PER_QUERY:
                    raise SystemExit(f'El mes {label} tiene {expected} documentos: hay que partirlo en más tramos')
                got += download(works_file, date_filter, expected, api_key)
                state['done_months'].append(label)
                state['count'] += 0
                state_file.write_text(json.dumps(state))
            if got < per_year[year] * 0.98:
                print(f'  AVISO: los meses de {year} suman {got} de {per_year[year]} documentos', flush=True)
        else:
            got = download(works_file, f'institutions.country_code:{country},publication_year:{year}', per_year[year], api_key)
        state['done_years'].append(year)
        state['count'] += got
        state_file.write_text(json.dumps(state))
        print(f'Año {year}: {got}/{per_year[year]}  |  total {state["count"]}/{declared}  ({(time.time() - started) / 60:.1f} min)', flush=True)
    state['done'] = True
    state_file.write_text(json.dumps(state))
    print(f'Documentos: {state["count"]} descargados (OpenAlex declara {declared})')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('country', help='Código ISO de 2 letras (p. ej. DO)')
    parser.add_argument('--api-key', default=None, help='Clave gratuita de OpenAlex (opcional)')
    parser.add_argument('--data-dir', default=str(Path(__file__).parent / 'data'))
    args = parser.parse_args()

    country = args.country.upper()
    out_dir = Path(args.data_dir) / country
    out_dir.mkdir(parents=True, exist_ok=True)
    fetch_institutions(country, out_dir, args.api_key)
    fetch_works(country, out_dir, args.api_key)


if __name__ == '__main__':
    sys.exit(main())
