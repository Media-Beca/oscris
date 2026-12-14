"""Carga en DSpace a través de su API REST. Usa solo la librería estándar.

A diferencia de los otros dos scripts, ESTE SÍ CAMBIA DSpace (salvo con -v/--validate-only, que solo crea un registro de
proceso). Credenciales por variables de entorno: DSPACE_USER (por defecto admin@oscris.local) y DSPACE_PASSWORD.
Para consultar la base de datos usa `docker exec oscris-dspacedb psql` (el contenedor debe estar en marcha); dentro de
Docker Compose (servicio `carga`) define DSPACE_DB_HOST y se conecta directamente con `psql -h` (contraseña en PGPASSWORD).

Uso (cada país tiene su comunidad, con las colecciones Documentos, Investigadores e Instituciones):
    python dspace_load.py setup DO                                   # crea (o renombra) la comunidad y sus 3 colecciones
    python dspace_load.py import out/DO-pilot150/import.csv -v       # validación en seco con metadata-import
                                                                     # (solo vale para el primer lote: un lote posterior apunta a
                                                                     # ítems de lotes anteriores que aún no existen)
    python dspace_load.py import out/DO-pilot150/import.csv          # carga un CSV
    python dspace_load.py next out/DO-all/lotes                      # carga el siguiente lote que falte (--count N para varios)
    python dspace_load.py shared out/JM-all/lotes                    # tras cargar los lotes: mapea/enlaza los documentos compartidos con otros países (-v: en seco)
    python dspace_load.py person-years DO                            # completa los años de publicación de las personas ya cargadas
    python dspace_load.py status DO                                  # compara base de datos y buscador
    python dspace_load.py recover                                    # desbloquea DSpace tras un apagado brusco en plena carga
    python dspace_load.py purge DO --expect 414 --yes                # borra TODO lo que hay en las 3 colecciones del país
    python dspace_load.py purge-demo --expect-items 482 --expect-communities 6 --yes   # borra lo que no es de OSCRIS

IMPORTANTE: `metadata-import` crea un ítem nuevo cada vez que ve una fila con id `+`, así que repetir una carga DUPLICA.
Por eso `import` y `next` consultan la base de datos y omiten las filas cuyo `dc.identifier.openalex` ya existe.
`metadata-import` guarda de 100 en 100 filas (medido): si una carga se interrumpe queda guardado un bloque inicial de
filas completas, sin ítems a medias, y volver a lanzar `next` sigue desde ahí. Si el corte fue un apagado brusco, DSpace no
arranca hasta ejecutar `recover` (ver la función).
"""
import argparse
import csv
import http.cookiejar
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

API = os.environ.get('DSPACE_API', 'http://localhost:8080/server/api')
HERE = Path(__file__).parent

# Los 13 estados soberanos del Caribe insular: la comunidad lleva el nombre del país
COUNTRIES = {
    'AG': 'Antigua y Barbuda', 'BS': 'Bahamas', 'BB': 'Barbados', 'CU': 'Cuba', 'DM': 'Dominica',
    'DO': 'República Dominicana', 'GD': 'Granada', 'HT': 'Haití', 'JM': 'Jamaica', 'KN': 'San Cristóbal y Nieves',
    'LC': 'Santa Lucía', 'VC': 'San Vicente y las Granadinas', 'TT': 'Trinidad y Tobago',
}
COLLECTIONS = {
    'Publication': 'Documentos',
    'Person': 'Investigadores',
    'OrgUnit': 'Instituciones',
}
DB_CONTAINER = os.environ.get('DSPACE_DB_CONTAINER', 'oscris-dspacedb')
DB_HOST = os.environ.get('DSPACE_DB_HOST')  # si existe, `psql` se conecta directo; si no, se usa `docker exec` en DB_CONTAINER
SKIP_LINKS = os.environ.get('OSCRIS_SKIP_LINKS') == '1'  # carga rápida: omite el segundo paso de enlaces a instituciones


def _pause_seconds():
    value = os.environ.get('OSCRIS_PAUSE_SECONDS', '')
    pause_file = HERE / 'out' / 'PAUSA'
    if not value and pause_file.exists():
        value = pause_file.read_text(encoding='utf-8').strip()
    try:
        return max(0, int(value))
    except ValueError:
        return 0


PAUSE_SECONDS = _pause_seconds()  # pausa entre lotes para dejar respirar a DSpace/PostgreSQL


def psql_argv(*options, stdin=False):
    """Comando de psql: directo contra DSPACE_DB_HOST (p. ej. dentro de Docker Compose) o a través de `docker exec`."""
    if DB_HOST:
        return ['psql', '-h', DB_HOST, '-U', 'dspace', '-d', 'dspace', *options]
    return ['docker', 'exec', *(['-i'] if stdin else []), DB_CONTAINER, 'psql', '-U', 'dspace', '-d', 'dspace', *options]


def collections_file(country):
    return HERE / f'colecciones-{country}.json'


def psql(query):
    """Filas (separadas por líneas) de una consulta a la base de datos de DSpace."""
    result = subprocess.run(psql_argv('-t', '-A', '-c', query),
                            capture_output=True, encoding='utf-8')
    if result.returncode != 0:
        raise SystemExit(f'Error consultando la base de datos: {result.stderr.strip()[:300]}')
    return [line.strip() for line in result.stdout.splitlines() if line.strip()]


class Dspace:
    def __init__(self, user, password):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.xsrf = None
        self.token = None
        self.call('GET', '/authn/status')
        response = self.call('POST', '/authn/login', form={'user': user, 'password': password}, raw=True)
        authorization = response.headers.get('Authorization')
        if not authorization:
            raise SystemExit('No se pudo iniciar sesión en DSpace (usuario o contraseña incorrectos)')
        self.token = authorization.split(' ', 1)[1]

    def call(self, method, path, json_body=None, form=None, multipart=None, raw=False, retry=True, content_type=None):
        url = path if path.startswith('http') else API + path
        headers = {}
        data = None
        if json_body is not None:
            data = json.dumps(json_body).encode('utf-8')
            headers['Content-Type'] = content_type or 'application/json'
        elif form is not None:
            data = urllib.parse.urlencode(form).encode('utf-8')
            headers['Content-Type'] = 'application/x-www-form-urlencoded'
        elif multipart is not None:
            boundary = uuid.uuid4().hex
            data = b''
            for name, (filename, content, part_type) in multipart.items():
                disposition = f'form-data; name="{name}"' + (f'; filename="{filename}"' if filename else '')
                data += (f'--{boundary}\r\nContent-Disposition: {disposition}\r\nContent-Type: {part_type}\r\n\r\n').encode()
                data += content + b'\r\n'
            data += f'--{boundary}--\r\n'.encode()
            headers['Content-Type'] = f'multipart/form-data; boundary={boundary}'
        if self.xsrf:
            headers['X-XSRF-TOKEN'] = self.xsrf
        if self.token:
            headers['Authorization'] = f'Bearer {self.token}'
        request = urllib.request.Request(url, data=data, method=method, headers=headers)
        try:
            response = self.opener.open(request, timeout=300)
        except urllib.error.HTTPError as error:
            self.xsrf = error.headers.get('DSPACE-XSRF-TOKEN') or self.xsrf
            if error.code == 403 and retry and 'CSRF' in error.read(500).decode('utf-8', 'replace').upper():
                return self.call(method, path, json_body, form, multipart, raw, retry=False, content_type=content_type)
            raise SystemExit(f'HTTP {error.code} en {method} {url}')
        self.xsrf = response.headers.get('DSPACE-XSRF-TOKEN') or self.xsrf
        if raw:
            return response
        body = response.read()
        return json.loads(body) if body else {}

    def text(self, url):
        request = urllib.request.Request(url, headers={'Authorization': f'Bearer {self.token}'})
        with self.opener.open(request, timeout=300) as response:
            return response.read().decode('utf-8', 'replace')


def connect():
    password = os.environ.get('DSPACE_PASSWORD')
    if not password:
        raise SystemExit('Falta la variable de entorno DSPACE_PASSWORD')
    return Dspace(os.environ.get('DSPACE_USER', 'admin@oscris.local'), password)


def country_arg(value):
    code = value.upper()
    if code not in COUNTRIES:
        raise SystemExit(f'País no válido: {value}. Opciones: {", ".join(COUNTRIES)}')
    return code


# ---------------------------------------------------------------------------------------------------------- comunidades

def setup(country):
    dspace = connect()
    name = COUNTRIES[country]
    saved = json.loads(collections_file(country).read_text(encoding='utf-8')) if collections_file(country).exists() else {}
    community = None
    if saved.get('community'):
        # Si la comunidad ya existe con otro nombre (p. ej. la del piloto), se renombra en vez de crear otra
        community = dspace.call('GET', f'/core/communities/{saved["community"]}')
        if community['name'] != name:
            dspace.call('PATCH', f'/core/communities/{community["uuid"]}', json_body=[
                {'op': 'replace', 'path': '/metadata/dc.title/0', 'value': {'value': name}}], content_type='application/json-patch+json')
            print(f'Comunidad renombrada: "{community["name"]}" -> "{name}"')
        else:
            print(f'Comunidad ya existe: {name} {community["uuid"]}')
    else:
        community = dspace.call('POST', '/core/communities', json_body={'name': name, 'metadata': {'dc.title': [{'value': name}]}})
        print(f'Comunidad creada: {name} {community["uuid"]}')
    existing = dspace.call('GET', f'/core/communities/{community["uuid"]}/collections?size=100')
    by_name = {c['name']: c for c in existing.get('_embedded', {}).get('collections', [])}
    result, uuids = {}, {}
    for entity, collection_name in COLLECTIONS.items():
        collection = by_name.get(collection_name)
        if collection:
            print(f'Colección ya existe: {collection_name} {collection["uuid"]}')
        else:
            collection = dspace.call('POST', f'/core/collections?parent={community["uuid"]}', json_body={
                'name': collection_name,
                'metadata': {'dc.title': [{'value': collection_name}], 'dspace.entity.type': [{'value': entity}]}})
            print(f'Colección creada: {collection_name} {collection["uuid"]}')
        # metadata-import identifica la colección de destino por su handle, no por su UUID
        result[entity] = collection['handle']
        uuids[entity] = collection['uuid']
    result['uuids'] = uuids
    result['community'] = community['uuid']
    collections_file(country).write_text(json.dumps(result, indent=1), encoding='utf-8')
    print(f'Handles y UUID guardados en {collections_file(country).name}')


# -------------------------------------------------------------------------------------------------------------- carga

def openalex_ids_in_database():
    """Identificadores de OpenAlex que ya existen en DSpace (fuente de verdad para no duplicar)."""
    rows = psql("select text_value from metadatavalue where metadata_field_id = (select f.metadata_field_id "
                "from metadatafieldregistry f join metadataschemaregistry s on s.metadata_schema_id = f.metadata_schema_id "
                "where s.short_id = 'dc' and f.element = 'identifier' and f.qualifier = 'openalex')")
    return set(rows)


def pending_rows(csv_path):
    with open(csv_path, encoding='utf-8', newline='') as handle:
        reader = csv.DictReader(handle)
        fieldnames = reader.fieldnames
        rows = list(reader)
    existing = openalex_ids_in_database()
    return fieldnames, rows, [row for row in rows if row['dc.identifier.openalex'] not in existing]


RECONNECT_SECONDS = 20 * 60  # cuánto se espera a que DSpace vuelva (suspensión del equipo, reinicio de Docker...)


def process_info(dspace, process_id):
    """Estado de un proceso. Si DSpace no responde (equipo suspendido, contenedor reiniciándose) reintenta hasta
    RECONNECT_SECONDS y, si la sesión caducó, vuelve a iniciar sesión. Devuelve (conexión, información)."""
    deadline = time.time() + RECONNECT_SECONDS
    warned = False
    while True:
        try:
            return dspace, dspace.call('GET', f'/system/processes/{process_id}')
        except (urllib.error.URLError, OSError, SystemExit) as error:
            if time.time() > deadline:
                raise SystemExit(
                    f'DSpace no responde desde hace {RECONNECT_SECONDS // 60} minutos ({error}). El lote puede haber avanzado '
                    'hasta la última tanda de 100 filas guardada: cuando DSpace vuelva (si no arranca tras un apagado '
                    'brusco, ejecutar `python dspace_load.py recover`), lanzar `next` otra vez: omite lo ya cargado.')
            if not warned:
                print('Sin conexión con DSpace; sigo esperando (si se reinicia, el proceso se da por fallido)...', flush=True)
                warned = True
            time.sleep(15)
            try:
                dspace = connect()  # por si la sesión caducó mientras tanto
            except (urllib.error.URLError, OSError, SystemExit):
                pass


# Enlaces a instituciones: se crean en un segundo paso. Crearlos junto con cada ítem hace la carga cada vez más lenta
# (medido: de 2 a 7 s por fila entre el lote 1 y el 8) porque cada enlace obliga a DSpace a recalcular todo lo que ya está
# enlazado a esa institución, y las 61 instituciones acumulan cientos de enlaces. Cargando primero sin ellos fue de ~1 s por
# fila (prueba de 100 filas), y añadirlos después con metadata-import en modo actualización costó ~1 s por enlace.
LINK_COLUMNS = ('relation.isOrgUnitOfPublication', 'relation.isOrgUnitOfPerson')
LINKS_STATE = 'enlaces-hechos.json'  # junto a los lotes: nombres de los lotes cuyo segundo paso terminó


def links_done(source):
    state = source.parent / LINKS_STATE
    return source.name in (json.loads(state.read_text(encoding='utf-8')) if state.exists() else [])


def mark_links_done(source):
    state = source.parent / LINKS_STATE
    done = json.loads(state.read_text(encoding='utf-8')) if state.exists() else []
    if source.name not in done:
        state.write_text(json.dumps(sorted(done + [source.name]), indent=1), encoding='utf-8')


def launch_and_wait(dspace, path, validate_only, silent):
    """Lanza `metadata-import` con el CSV `path` y espera. Devuelve (conexión, estado, texto de salida)."""
    properties = [{'name': '-f', 'value': path.name}]
    if validate_only:
        properties.append({'name': '-v'})
    if silent:
        properties.append({'name': '-s'})
    started = time.time()
    process = dspace.call('POST', '/system/scripts/metadata-import/processes', multipart={
        'properties': (None, json.dumps(properties).encode('utf-8'), 'application/json'),
        'file': (path.name, path.read_bytes(), 'text/csv'),
    })
    process_id = process['processId']
    print(f'Proceso {process_id} lanzado ({"validación en seco" if validate_only else "carga real"})', flush=True)
    status = process['processStatus']
    while status in ('SCHEDULED', 'RUNNING'):
        time.sleep(5)
        dspace, info = process_info(dspace, process_id)
        status = info['processStatus']
    dspace, info = process_info(dspace, process_id)
    print(f'Resultado: {status}; inicio {info.get("startTime")}; fin {info.get("endTime")}; duración total {time.time() - started:.0f}s')
    text = ''
    try:
        output = dspace.call('GET', f'/system/processes/{process_id}/output')
        text = dspace.text(output['_links']['content']['href'])
        problems = [line for line in text.splitlines() if ' ERROR ' in line or ' WARN ' in line]
        print(f'Líneas de ERROR/WARN en la salida: {len(problems)}')
        print('\n'.join(problems[:5]))
    except Exception as error:  # el proceso puede no tener salida
        print(f'(sin salida disponible: {error})')
    return dspace, status, text


def add_links(source, rows, dspace):
    """Segundo paso: añade a los ítems ya cargados sus enlaces a instituciones (idempotente: lo que ya está no se repite)."""
    wanted = [row for row in rows if any(row[column] for column in LINK_COLUMNS)]
    uuid_of = {}
    for line in psql("select m.text_value, m.dspace_object_id from metadatavalue m "
                     "join metadatafieldregistry f on f.metadata_field_id = m.metadata_field_id "
                     "and f.element = 'identifier' and f.qualifier = 'openalex' "
                     "where m.dspace_object_id in (select uuid from item)"):
        openalex, uuid_value = line.split('|')
        uuid_of[openalex] = uuid_value
    missing = [row['dc.identifier.openalex'] for row in wanted if row['dc.identifier.openalex'] not in uuid_of]
    if missing:
        print(f'No se pueden añadir los enlaces: {len(missing)} ítems del lote no están en la base (p. ej. {missing[0]})')
        return 1
    path = source.with_name(source.stem + '.enlaces.csv')
    columns = ['id', *LINK_COLUMNS]
    with open(path, 'w', encoding='utf-8', newline='') as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        writer.writerows({'id': uuid_of[row['dc.identifier.openalex']], **{c: row[c] for c in LINK_COLUMNS}} for row in wanted)
    print(f'Enlaces a instituciones: {len(wanted)} ítems', flush=True)
    dspace, status, _ = launch_and_wait(dspace, path, validate_only=False, silent=True)
    path.unlink()
    if status != 'COMPLETED':
        return 1
    mark_links_done(source)
    return 0


def run_import(csv_path, validate_only, silent):
    source = Path(csv_path)
    fieldnames, rows, pending = pending_rows(source)
    print(f'{source.name}: {len(rows)} filas; {len(rows) - len(pending)} ya existen en DSpace (se omiten); {len(pending)} por cargar')
    if not pending and (validate_only or SKIP_LINKS or links_done(source)):
        return 0
    dspace = connect()
    if pending:
        path = source.with_name(source.stem + '.pendiente.csv')
        if validate_only:
            # La validación en seco resuelve el tipo de entidad de cada fila a partir de la columna `dspace.entity.type`;
            # la carga real NO debe llevarla (DSpace la pone por la colección y duplicada rompe el indexado), así que
            # solo la lleva esta copia temporal, deducida de la colección de destino.
            entity_of = {}
            for file in HERE.glob('colecciones-*.json'):
                data = json.loads(file.read_text(encoding='utf-8'))
                entity_of.update({data[entity]: entity for entity in COLLECTIONS})
            fieldnames = fieldnames + ['dspace.entity.type']
            pending = [{**row, 'dspace.entity.type': entity_of.get(row['collection'], '')} for row in pending]
        else:
            # Carga real: sin los enlaces a instituciones (se añaden después, ver más arriba)
            pending = [{**row, **{column: '' for column in LINK_COLUMNS}} for row in pending]
        with open(path, 'w', encoding='utf-8', newline='') as handle:
            writer = csv.DictWriter(handle, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(pending)
        dspace, status, _ = launch_and_wait(dspace, path, validate_only, silent)
        path.unlink()
        if status != 'COMPLETED':
            return 1
    if validate_only:
        return 0
    if SKIP_LINKS:
        print('Enlaces a instituciones omitidos (OSCRIS_SKIP_LINKS=1)', flush=True)
        return 0
    return add_links(source, rows, dspace)


BATCH_NAME = re.compile(r'^lote-(\d+)\.csv$')


def batch_pending(file):
    """¿Falta algo por cargar de este lote (filas, o los enlaces a instituciones)?"""
    return bool(pending_rows(file)[2]) or (not SKIP_LINKS and not links_done(file))


def next_batches(directory, count):
    # Solo `lote-NN.csv`: las copias temporales (`*.pendiente.csv`, `*.enlaces.csv`) que deje un corte no son lotes
    def lote_num(path):
        match = BATCH_NAME.match(path.name)
        return int(match.group(1)) if match else 10**9
    files = sorted((f for f in Path(directory).glob('lote-*.csv') if BATCH_NAME.match(f.name)), key=lote_num)
    if not files:
        raise SystemExit(f'No hay lotes lote-*.csv en {directory}')
    loaded = 0
    for number, file in enumerate(files, start=1):
        if not batch_pending(file):
            continue
        if PAUSE_SECONDS:
            print(f'Pausa de {PAUSE_SECONDS}s antes del lote {number}...', flush=True)
            time.sleep(PAUSE_SECONDS)
        print(f'=== Lote {number}/{len(files)} ({file.name}) ===', flush=True)
        if run_import(file, validate_only=False, silent=True) != 0:
            print('El lote FALLÓ: no se sigue con los demás. Lo ya guardado (tandas de 100 filas) está completo; '
                  'volver a lanzar `next` sigue desde ahí. Si DSpace no arranca, ejecutar `recover`.')
            return 1
        loaded += 1
        remaining = sum(1 for other in files[number:] if batch_pending(other))
        print(f'Lotes que faltan: {remaining}')
        if loaded >= count:
            return 0
    print('No quedan lotes pendientes' if loaded == 0 else 'Se cargaron todos los lotes pendientes')
    return 0


def recover():
    """Tras un apagado brusco (corte de luz, contenedor matado) con una importación en marcha, el proceso queda en
    RUNNING en la base de datos y DSpace NO arranca: al iniciar intenta marcarlo como fallido, no puede crear su registro
    de salida y se apaga. Esto lo marca como FAILED (lo que DSpace querría hacer) para que arranque. Solo actúa con
    DSpace parado."""
    try:
        urllib.request.urlopen(API, timeout=5)
    except urllib.error.HTTPError:
        pass
    except (urllib.error.URLError, OSError):
        stuck = psql("update process set status = 'FAILED', finished_time = now() "
                     "where status in ('RUNNING', 'SCHEDULED') returning process_id")
        stuck = [line for line in stuck if line.isdigit()]
        print(f'Procesos marcados como fallidos: {stuck or "ninguno"}')
        print('Ahora arranca el backend (docker start oscris-dspace) y vuelve a lanzar `next`.')
        return
    raise SystemExit('DSpace está respondiendo: `recover` solo es para cuando no arranca. Si hay un proceso en marcha, déjalo terminar.')


# ------------------------------------------------------------------------------------------------ documentos compartidos

SHARED_FILE = 'compartidos.csv'
SHARED_CHUNK = 250  # documentos por importación (cada uno suele llevar varios enlaces)


def psql_script(sql):
    """Como `psql`, pero la consulta va por la entrada estándar (admite listas largas de identificadores)."""
    result = subprocess.run(psql_argv('-q', '-t', '-A', '-F', '|', '-f', '-', stdin=True),
                            input=sql, capture_output=True, encoding='utf-8')
    if result.returncode != 0:
        raise SystemExit(f'Error consultando la base de datos: {result.stderr.strip()[:300]}')
    return [line for line in result.stdout.splitlines() if line.strip()]


def quoted(values):
    for value in values:
        if not re.fullmatch(r'[0-9a-f-]{36}|https://openalex\.org/[A-Z]\d+', value):
            raise SystemExit(f'Identificador con formato inesperado: {value!r}')
    return ', '.join(f"'{v}'" for v in values)


OPENALEX_FIELD = ("(select f.metadata_field_id from metadatafieldregistry f join metadataschemaregistry s on "
                  "s.metadata_schema_id = f.metadata_schema_id where s.short_id = 'dc' and f.element = 'identifier' and f.qualifier = 'openalex')")


def shared_update_rows(chunk):
    """Filas de actualización (id = uuid) para los documentos compartidos de `chunk`; solo los que tienen algo que cambiar.

    `metadata-import` en modo actualización SUSTITUYE la lista de colecciones y de enlaces de cada columna (lo que no se
    nombra se quita: comprobado en seco), así que cada fila lleva lo que el documento ya tiene más lo nuevo. Los autores
    nuevos que se enlazan a una Persona dejan de ser texto en `dc.contributor.author` (si no, saldrían dos veces).
    """
    sys.path.insert(0, str(HERE))
    from openalex_prepare import name_key
    wanted = {row['dc.identifier.openalex'] for row in chunk}
    for row in chunk:
        for column in ('relation.isAuthorOfPublication', 'relation.isOrgUnitOfPublication'):
            wanted.update(r[len('dc.identifier.openalex:'):] for r in row[column].split('||') if r)
    uuid_of = {}
    for line in psql_script(f"select m.text_value, m.dspace_object_id from metadatavalue m where m.metadata_field_id = {OPENALEX_FIELD} "
                            f"and m.text_value in ({quoted(sorted(wanted))}) and m.dspace_object_id in (select uuid from item);"):
        openalex, uuid_value = line.split('|')
        uuid_of[openalex] = uuid_value
    missing = [i for i in wanted if i not in uuid_of]
    if missing:
        raise SystemExit(f'Faltan {len(missing)} ítems en DSpace (documentos, personas o instituciones), p. ej. {missing[0]}. '
                         'Cargar antes todos los lotes del país con `next`.')
    docs = [uuid_of[row['dc.identifier.openalex']] for row in chunk]
    uuids = quoted(docs)
    collections = {}
    for line in psql_script(f"select i.uuid, h.handle from item i join collection2item c on c.item_id = i.uuid join handle h on h.resource_id = c.collection_id "
                            f"where i.uuid in ({uuids}) order by i.uuid, (c.collection_id = i.owning_collection) desc, h.handle;"):
        uuid_value, handle = line.split('|')
        collections.setdefault(uuid_value, []).append(handle)
    links = {}
    for line in psql_script(f"select r.left_id, t.leftward_type, o.text_value from relationship r join relationship_type t on t.id = r.type_id "
                            f"and t.leftward_type in ('isAuthorOfPublication', 'isOrgUnitOfPublication') join metadatavalue o on o.dspace_object_id = r.right_id "
                            f"and o.metadata_field_id = {OPENALEX_FIELD} where r.left_id in ({uuids}) order by r.left_id, t.leftward_type, r.left_place;"):
        left, kind, openalex = line.split('|')
        links.setdefault((left, kind), []).append(openalex)
    texts = {}
    for line in psql_script(f"select m.dspace_object_id, m.text_value from metadatavalue m join metadatafieldregistry f on f.metadata_field_id = m.metadata_field_id "
                            f"and f.element = 'contributor' and f.qualifier = 'author' where m.dspace_object_id in ({uuids}) order by m.dspace_object_id, m.place;"):
        uuid_value, text = line.split('|', 1)
        texts.setdefault(uuid_value, []).append(text)

    rows = []
    for row in chunk:
        uuid_value = uuid_of[row['dc.identifier.openalex']]
        handles = list(collections.get(uuid_value, []))
        if row['collection'] not in handles:
            handles.append(row['collection'])
        authors = list(links.get((uuid_value, 'isAuthorOfPublication'), []))
        orgs = list(links.get((uuid_value, 'isOrgUnitOfPublication'), []))
        new_authors = [r[len('dc.identifier.openalex:'):] for r in row['relation.isAuthorOfPublication'].split('||') if r]
        new_orgs = [r[len('dc.identifier.openalex:'):] for r in row['relation.isOrgUnitOfPublication'].split('||') if r]
        authors += [a for a in new_authors if a not in authors]
        orgs += [o for o in new_orgs if o not in orgs]
        # Un texto por autor enlazado, con el mismo nombre (sin tildes ni mayúsculas)
        pending = [name_key(n) for n in row['autores'].split('||') if n]
        kept = []
        for text in texts.get(uuid_value, []):
            key = name_key(text)
            if key in pending:
                pending.remove(key)
            else:
                kept.append(text)
        unchanged = (handles == collections.get(uuid_value, []) and authors == links.get((uuid_value, 'isAuthorOfPublication'), [])
                     and orgs == links.get((uuid_value, 'isOrgUnitOfPublication'), []) and kept == texts.get(uuid_value, []))
        if unchanged:
            continue
        rows.append({'id': uuid_value, 'collection': '||'.join(handles), 'dc.contributor.author': '||'.join(kept),
                     'relation.isAuthorOfPublication': '||'.join('dc.identifier.openalex:' + a for a in authors),
                     'relation.isOrgUnitOfPublication': '||'.join('dc.identifier.openalex:' + o for o in orgs)})
    return rows


def shared(directory, validate_only, limit):
    """Mapea a la colección Documentos de este país los documentos que ya cargó otro país y les enlaza los autores e
    instituciones de este país, sin duplicar nada. Idempotente. Va DESPUÉS de cargar todos los lotes (`next`)."""
    source = Path(directory) / SHARED_FILE
    if not source.exists():
        raise SystemExit(f'No existe {source}')
    with open(source, encoding='utf-8', newline='') as handle:
        todo = list(csv.DictReader(handle))
    print(f'{len(todo)} documentos compartidos con otros países', flush=True)
    dspace = connect()
    done = 0
    for start in range(0, len(todo), SHARED_CHUNK):
        rows = shared_update_rows(todo[start:start + SHARED_CHUNK])
        if limit:
            rows = rows[:max(limit - done, 0)]
        if not rows:
            if limit and done >= limit:
                break
            continue
        path = Path(directory) / f'compartidos-{start // SHARED_CHUNK + 1:03d}.tmp.csv'
        columns = ['id', 'collection', 'dc.contributor.author', 'relation.isAuthorOfPublication', 'relation.isOrgUnitOfPublication']
        with open(path, 'w', encoding='utf-8', newline='') as handle:
            writer = csv.DictWriter(handle, fieldnames=columns)
            writer.writeheader()
            writer.writerows(rows)
        print(f'--- {len(rows)} documentos por actualizar (de {len(todo[start:start + SHARED_CHUNK])})', flush=True)
        dspace, status_value, text = launch_and_wait(dspace, path, validate_only, silent=not validate_only)
        if validate_only:
            print(text[-3000:])
        path.unlink()
        if status_value != 'COMPLETED':
            print('Falló: no se sigue. Es idempotente: se puede volver a lanzar.')
            return 1
        done += len(rows)
        if limit and done >= limit:
            break
    print(f'Documentos compartidos {"que cambiarían" if validate_only else "actualizados"}: {done}')
    return 0


# ----------------------------------------------------------------------------------------------------------- consulta

def status(country):
    saved = json.loads(collections_file(country).read_text(encoding='utf-8'))
    dspace = connect()
    print(f'{COUNTRIES[country]}: comunidad {saved["community"]}')
    for entity, uuid_value in saved['uuids'].items():
        in_db = psql(f"select count(*) from collection2item where collection_id = '{uuid_value}'")[0]
        indexed = dspace.call('GET', f'/discover/search/objects?scope={uuid_value}&size=1')['_embedded']['searchResult']['page']['totalElements']
        mark = '' if int(in_db) == int(indexed) else '   <-- DIFERENCIA: ejecutar el script index-discovery'
        print(f'  {COLLECTIONS[entity]:<15} base de datos {in_db:>6}   buscador {indexed:>6}{mark}')


# ------------------------------------------------------------------------------------------------------------ borrado

def delete_items(dspace, uuids):
    started = time.time()
    for number, uuid_value in enumerate(uuids, start=1):
        dspace.call('DELETE', f'/core/items/{uuid_value}')
        if number % 50 == 0 or number == len(uuids):
            print(f'  borrados {number}/{len(uuids)} ({time.time() - started:.0f}s)', flush=True)


def person_years_update(country):
    """Escribe `dc.coverage.temporal` (años en que publicó) en las personas ya cargadas, a partir de lo descargado."""
    sys.path.insert(0, str(HERE))
    import openalex_prepare
    works = list(openalex_prepare.read_works(HERE / 'data' / country / 'works.jsonl.gz'))
    years = openalex_prepare.person_years(works, country)
    uuids = json.loads(collections_file(country).read_text(encoding='utf-8'))['uuids']
    rows = psql("select mv.text_value || '|' || ci.item_id from collection2item ci join metadatavalue mv on mv.dspace_object_id = ci.item_id "
                "where ci.collection_id = '" + uuids['Person'] + "' and mv.metadata_field_id = (select f.metadata_field_id from metadatafieldregistry f "
                "join metadataschemaregistry s on s.metadata_schema_id = f.metadata_schema_id where s.short_id = 'dc' and f.element = 'identifier' and f.qualifier = 'openalex')")
    has_years = set(psql("select dspace_object_id from metadatavalue where metadata_field_id = (select f.metadata_field_id from metadatafieldregistry f "
                         "join metadataschemaregistry s on s.metadata_schema_id = f.metadata_schema_id where s.short_id = 'dc' and f.element = 'coverage' and f.qualifier = 'temporal')"))
    dspace = connect()
    done = 0
    for row in rows:
        author_id, item_uuid = row.rsplit('|', 1)
        values = [{'value': str(y)} for y in years.get(author_id, [])]
        if not values:
            continue
        operations = []
        if item_uuid in has_years:
            operations.append({'op': 'remove', 'path': '/metadata/dc.coverage.temporal'})
        operations.append({'op': 'add', 'path': '/metadata/dc.coverage.temporal', 'value': values})
        dspace.call('PATCH', f'/core/items/{item_uuid}', json_body=operations, content_type='application/json-patch+json')
        done += 1
        if done % 50 == 0:
            print(f'  {done}/{len(rows)}', flush=True)
    print(f'Años de publicación escritos en {done} personas')


def purge(country, expected, confirmed):
    """Borra todos los ítems de las 3 colecciones de un país (documentos primero, luego personas e instituciones)."""
    if not confirmed:
        raise SystemExit('Falta --yes: este comando borra ítems')
    uuids = json.loads(collections_file(country).read_text(encoding='utf-8'))['uuids']
    ordered = []
    for entity in ('Publication', 'Person', 'OrgUnit'):
        # Solo los ítems cuya colección propietaria es esta: los mapeados (documentos compartidos) son de otro país
        ordered.extend(psql(f"select uuid from item where owning_collection = '{uuids[entity]}'"))
    print(f'{len(ordered)} ítems en las 3 colecciones (se esperaban {expected})')
    if len(ordered) != expected:
        raise SystemExit('El número no coincide con lo esperado: no se borra nada')
    delete_items(connect(), ordered)
    print('Colecciones vaciadas')


def own_collections():
    """UUID de colecciones y comunidades de OSCRIS (las de todos los países ya configurados)."""
    collections, communities = set(), set()
    for file in HERE.glob('colecciones-*.json'):
        data = json.loads(file.read_text(encoding='utf-8'))
        collections.update(data['uuids'].values())
        communities.add(data['community'])
    if not communities:
        raise SystemExit('No hay ningún colecciones-<PAIS>.json: no se sabe qué es de OSCRIS, no se borra nada')
    return collections, communities


def purge_demo(expect_items, expect_communities, confirmed):
    """Borra lo que NO es de OSCRIS: ítems archivados fuera de nuestras colecciones, borradores de envío y comunidades de demo."""
    if not confirmed:
        raise SystemExit('Falta --yes: este comando borra datos')
    collections, communities = own_collections()
    keep = ', '.join(f"'{c}'" for c in collections)
    items = psql("select i.uuid from item i where i.in_archive and not exists (select 1 from collection2item ci "
                 f"where ci.item_id = i.uuid and ci.collection_id in ({keep})) order by (select count(*) from metadatavalue mv "
                 "join metadatafieldregistry f on f.metadata_field_id = mv.metadata_field_id "
                 "join metadataschemaregistry s on s.metadata_schema_id = f.metadata_schema_id "
                 "where mv.dspace_object_id = i.uuid and s.short_id = 'dspace' and f.element = 'entity' and mv.text_value = 'Publication') desc")
    dspace = connect()
    page = dspace.call('GET', '/core/communities?size=200')
    demo_communities = [c for c in page['_embedded']['communities'] if c['uuid'] not in communities]
    drafts = psql('select workspace_item_id from workspaceitem')
    print(f'Ítems de demo: {len(items)} (se esperaban {expect_items}); comunidades de demo: {len(demo_communities)} '
          f'(se esperaban {expect_communities}): {[c["name"] for c in demo_communities]}; borradores de envío: {len(drafts)}')
    if len(items) != expect_items or len(demo_communities) != expect_communities:
        raise SystemExit('Los números no coinciden con lo esperado: no se borra nada')
    for draft in drafts:
        dspace.call('DELETE', f'/submission/workspaceitems/{draft}')
    print(f'Borradores de envío borrados: {len(drafts)}')
    delete_items(dspace, items)
    for community in demo_communities:
        dspace.call('DELETE', f'/core/communities/{community["uuid"]}')
        print(f'Comunidad borrada: {community["name"]}')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='command', required=True)
    sub.add_parser('setup').add_argument('country', type=country_arg)
    importer = sub.add_parser('import')
    importer.add_argument('csv')
    importer.add_argument('-v', '--validate-only', action='store_true')
    importer.add_argument('-s', '--silent', action='store_true', help='No listar los cambios en la salida')
    batches = sub.add_parser('next')
    batches.add_argument('directory')
    batches.add_argument('--count', type=int, default=1, help='Cuántos lotes cargar seguidos (por defecto 1)')
    shared_cmd = sub.add_parser('shared', help='Mapea y enlaza los documentos que ya cargó otro país (después de `next`)')
    shared_cmd.add_argument('directory')
    shared_cmd.add_argument('-v', '--validate-only', action='store_true')
    shared_cmd.add_argument('--limit', type=int, default=0, help='Actualizar solo los N primeros documentos con cambios')
    sub.add_parser('recover', help='Desbloquea el arranque de DSpace tras un apagado brusco durante una carga')
    sub.add_parser('status').add_argument('country', type=country_arg)
    sub.add_parser('person-years').add_argument('country', type=country_arg)
    purger = sub.add_parser('purge')
    purger.add_argument('country', type=country_arg)
    purger.add_argument('--expect', type=int, required=True, help='Número exacto de ítems que debe haber')
    purger.add_argument('--yes', action='store_true')
    demo = sub.add_parser('purge-demo')
    demo.add_argument('--expect-items', type=int, required=True)
    demo.add_argument('--expect-communities', type=int, required=True)
    demo.add_argument('--yes', action='store_true')
    args = parser.parse_args()

    if args.command == 'setup':
        setup(args.country)
    elif args.command == 'import':
        return run_import(args.csv, args.validate_only, args.silent)
    elif args.command == 'next':
        return next_batches(args.directory, args.count)
    elif args.command == 'shared':
        return shared(args.directory, args.validate_only, args.limit)
    elif args.command == 'recover':
        recover()
    elif args.command == 'status':
        status(args.country)
    elif args.command == 'person-years':
        person_years_update(args.country)
    elif args.command == 'purge':
        purge(args.country, args.expect, args.yes)
    elif args.command == 'purge-demo':
        purge_demo(args.expect_items, args.expect_communities, args.yes)
    return 0


if __name__ == '__main__':
    sys.exit(main())
