#!/usr/bin/env python3
"""Sitemap curado de OSCRIS, en tres idiomas (es, en, fr), añadido al sitemap_index.xml de DSpace.

DSpace genera cada noche (sitemap.cron, 01:15) un sitemap con todos los ítems, sin idiomas. Este script añade
sitemaps con las páginas más valiosas de la plataforma, cada una en sus tres versiones (?lang=es|en|fr) más la versión
sin parámetro (x-default), enlazadas entre sí con <xhtml:link rel="alternate" hreflang="...">, que es lo que Google
necesita para indexar cada idioma:

  sitemap-oscris-principal.xml  portada, países (comunidades y sus colecciones), listados e instituciones
  sitemap-oscris-perfiles.xml   los perfiles con más documentos (por defecto 5.000)
  sitemap-oscris-documentos.xml los documentos más citados (solo si existe el campo oscris.citations)

Uso, en el servidor (cron diario después del de DSpace):
    python3 sitemap_oscris.py [--base https://oscris.org] [--perfiles 5000] [--documentos 5000] [--generar-dspace]
--generar-dspace ejecuta antes `dspace generate-sitemaps` si el índice de DSpace no existe (p. ej. tras recrear el
contenedor, porque la carpeta de sitemaps no es persistente).
"""
import argparse
import os
import re
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from xml.sax.saxutils import escape

DB = os.environ.get('OSCRIS_DB_CONTAINER', 'oscris-db-1')
BACKEND = os.environ.get('OSCRIS_BACKEND_CONTAINER', 'oscris-dspace-1')
SITEMAP_DIR = '/dspace/sitemaps'
LANGS = ['es', 'en', 'fr']
STATIC = ['/home', '/community-list', '/browse/dateissued', '/browse/title', '/browse/author', '/browse/subject',
          '/info/privacy']
MAX_URLS = 50000  # límite de Google por sitemap


def psql(sql):
    result = subprocess.run(['docker', 'exec', '-i', DB, 'psql', '-U', 'dspace', '-d', 'dspace', '-At', '-F', '|'],
                            input=sql, capture_output=True, text=True)
    if result.returncode != 0:
        sys.exit(f'Error en la base de datos: {result.stderr[:300]}')
    return [line.split('|') for line in result.stdout.splitlines() if line.strip()]


FIELD = """(select f.metadata_field_id from metadatafieldregistry f join metadataschemaregistry s using (metadata_schema_id)
            where s.short_id = '{schema}' and f.element = '{element}' and f.qualifier {qualifier})"""


def field(schema, element, qualifier=None):
    return FIELD.format(schema=schema, element=element, qualifier=f"= '{qualifier}'" if qualifier else 'is null')


def items_of(entity):
    return (f"select i.uuid, i.last_modified from item i join metadatavalue t on t.dspace_object_id = i.uuid "
            f"and t.metadata_field_id = {field('dspace', 'entity', 'type')} and t.text_value = '{entity}' "
            f"where i.in_archive and not i.withdrawn and i.discoverable")


def iso(value):
    try:
        return datetime.fromisoformat(value.replace(' ', 'T')[:19]).strftime('%Y-%m-%d')
    except (ValueError, AttributeError):
        return None


def pages(base, args):
    """(nombre del sitemap, [(ruta, lastmod)])"""
    main = [(path, None) for path in STATIC]
    for uuid, modified in psql("select c.uuid, null from community c;"):
        main.append((f'/communities/{uuid}', iso(modified)))
    for uuid, modified in psql("select c.uuid, null from collection c;"):
        main.append((f'/collections/{uuid}', iso(modified)))
    # Instituciones: todas las que tienen documentos, de más a menos
    for uuid, modified, _ in psql(f"""
        with o as ({items_of('OrgUnit')})
        select o.uuid, o.last_modified, count(r.id) n from o
        join relationship r on r.right_id = o.uuid
        join relationship_type t on t.id = r.type_id and t.leftward_type = 'isOrgUnitOfPublication'
        group by 1, 2 order by n desc;"""):
        main.append((f'/entities/orgunit/{uuid}', iso(modified)))
    result = [('principal', main)]

    people = psql(f"""
        with p as ({items_of('Person')})
        select p.uuid, p.last_modified, count(r.id) n from p
        join relationship r on r.right_id = p.uuid
        join relationship_type t on t.id = r.type_id and t.leftward_type = 'isAuthorOfPublication'
        group by 1, 2 order by n desc, 1 limit {int(args.perfiles)};""")
    result.append(('perfiles', [(f'/entities/person/{u}', iso(m)) for u, m, _ in people]))

    has_citations = psql(f"select count(*) from ({field('oscris', 'citations')}) x;")
    if has_citations and has_citations[0][0] != '0' and args.documentos:
        docs = psql(f"""
            with d as ({items_of('Publication')})
            select d.uuid, d.last_modified from d join metadatavalue c on c.dspace_object_id = d.uuid
            and c.metadata_field_id = {field('oscris', 'citations')}
            order by c.text_value desc limit {int(args.documentos)};""")
        result.append(('documentos', [(f'/entities/publication/{u}', iso(m)) for u, m in docs]))
    return result


def sitemap_xml(base, entries):
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">']
    count = 0
    for path, lastmod in entries:
        variants = [(lang, f'{base}{path}?lang={lang}') for lang in LANGS] + [('x-default', f'{base}{path}')]
        if count + len(variants) > MAX_URLS:
            break
        links = ''.join(f'<xhtml:link rel="alternate" hreflang="{lang}" href="{escape(url)}"/>' for lang, url in variants)
        for _, url in variants:
            out.append(f'<url><loc>{escape(url)}</loc>' + (f'<lastmod>{lastmod}</lastmod>' if lastmod else '') + links + '</url>')
            count += 1
    out.append('</urlset>')
    return '\n'.join(out) + '\n', count


def backend_sh(command, check=True):
    result = subprocess.run(['docker', 'exec', BACKEND, 'sh', '-c', command], capture_output=True, text=True)
    if check and result.returncode != 0:
        sys.exit(f'Error en el backend ({command}): {result.stderr[:300]}')
    return result.stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--base', default='https://oscris.org')
    parser.add_argument('--perfiles', type=int, default=5000)
    parser.add_argument('--documentos', type=int, default=5000)
    parser.add_argument('--generar-dspace', action='store_true')
    args = parser.parse_args()
    base = args.base.rstrip('/')

    if not backend_sh(f'test -f {SITEMAP_DIR}/sitemap_index.xml && echo si', check=False).strip():
        if not args.generar_dspace:
            sys.exit(f'No existe {SITEMAP_DIR}/sitemap_index.xml de DSpace (usar --generar-dspace)')
        print('Generando los sitemaps de DSpace (todos los ítems)...', flush=True)
        backend_sh('/dspace/bin/dspace generate-sitemaps')

    today = datetime.now(timezone.utc).strftime('%Y-%m-%d')
    names = []
    for name, entries in pages(base, args):
        xml, count = sitemap_xml(base, entries)
        filename = f'sitemap-oscris-{name}.xml'
        with tempfile.NamedTemporaryFile('w', encoding='utf-8', suffix='.xml', delete=False) as handle:
            handle.write(xml)
        subprocess.run(['docker', 'cp', handle.name, f'{BACKEND}:{SITEMAP_DIR}/{filename}'], check=True)
        os.unlink(handle.name)
        names.append(filename)
        print(f'{filename}: {len(entries)} páginas, {count} URL (es, en, fr y x-default)')

    # Índice: el de DSpace, sin entradas OSCRIS anteriores, con las nuevas al principio
    index = backend_sh(f'cat {SITEMAP_DIR}/sitemap_index.xml')
    index = re.sub(r'<sitemap>\s*<loc>[^<]*sitemap-oscris-[^<]*</loc>.*?</sitemap>\s*', '', index, flags=re.S)
    ours = ''.join(f'<sitemap><loc>{base}/{n}</loc><lastmod>{today}</lastmod></sitemap>' for n in names)
    index = re.sub(r'(<sitemapindex[^>]*>)', r'\1' + ours.replace('\\', r'\\'), index, count=1)
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', suffix='.xml', delete=False) as handle:
        handle.write(index)
    subprocess.run(['docker', 'cp', handle.name, f'{BACKEND}:{SITEMAP_DIR}/sitemap_index.xml'], check=True)
    os.unlink(handle.name)
    print(f'sitemap_index.xml: {index.count("<sitemap>")} sitemaps ({len(names)} de OSCRIS)')


if __name__ == '__main__':
    main()
