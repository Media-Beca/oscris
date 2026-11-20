# Importación de OpenAlex a OSCRIS

Herramientas para llevar los documentos, investigadores e instituciones de un país del Caribe insular desde OpenAlex
al repositorio DSpace. Solo usan la librería estándar de Python (3.10 o superior). No modifican el backend de DSpace:
generan un CSV que se carga con el script `metadata-import` que ya trae DSpace.

## Pasos

1. **Descargar** (no toca DSpace): `python openalex_fetch.py DO`
   Guarda en `data/DO/` las instituciones del país y todos sus documentos (los que tienen al menos un autor afiliado a
   una institución del país). Se puede interrumpir y reanudar. Se pagina por año de publicación porque el paginado por
   cursor de OpenAlex exige clave de API a partir de la segunda página.
2. **Preparar** (no toca DSpace): `python openalex_prepare.py DO --pilot 150` o, para todo el país en lotes,
   `python openalex_prepare.py DO --all --collections colecciones-DO.json --batch-rows 1000 --exclude-csv out/DO-pilot150/import.csv`
   Escribe `import.csv`, `summary.txt`, `preview.md` y, con `--batch-rows`, `lotes/lote-NN.csv` y `lotes/plan.txt`.
   Cada lote es autocontenido: lleva sus documentos y las personas nuevas que esos documentos necesitan. DSpace no
   admite más de **1.000 ítems por importación** (`bulkedit.import.max.items`), por eso `--batch-rows` no puede pasar de 1000.
3. **Cargar** (cambia DSpace; con copia de seguridad previa): `dspace_load.py` (ver su cabecera)
   - `setup DO` crea o renombra la comunidad del país (lleva el nombre del país) y sus 3 colecciones.
   - `import <csv> -v` valida en seco (solo vale para el primer lote: los siguientes apuntan a ítems de lotes anteriores).
   - `next out/DO-all/lotes` carga el siguiente lote que falte (~2,2 s por fila medido: ~18 min un lote de 500 filas);
     `status DO` compara base de datos y buscador; `recover` desbloquea DSpace tras un apagado en plena carga (ver abajo).
   - `person-years DO` completa los años de publicación de las personas ya cargadas.
   - `purge DO ...` y `purge-demo ...` borran (piden el número exacto de ítems y `--yes`).

### Enlaces a instituciones: se añaden en un segundo paso

Cargar cada ítem con sus enlaces a instituciones hace la carga cada vez más lenta: de 2 s por fila (lote 1) a 7 s (lote 8),
y subiendo. Motivo: cada enlace obliga a DSpace a recalcular todo lo que ya está enlazado a esa institución (solo hay 61 y la
más enlazada ya tenía 828 enlaces). Prueba con 100 filas del lote 9: sin enlaces a instituciones, **1,0 s por fila**; añadirlos
después con `metadata-import` en modo actualización costó **~1 s por enlace** y las 100 filas quedaron idénticas a una carga
normal. Por eso, desde el lote 9, `next` e `import` hacen dos pasos por lote: (1) cargan las filas sin las columnas
`relation.isOrgUnitOf*`; (2) añaden esos enlaces a los ítems ya creados. El segundo paso es idempotente (repetirlo no duplica)
y su estado queda en `lotes/enlaces-hechos.json`; si se corta, el siguiente `next` lo retoma. Los lotes 1 a 8 se cargaron
con los enlaces incluidos.

### Documentos de varios países: se mapean, no se duplican (1/11/2026)

Un documento con autores de dos países (p. ej. Jamaica y Trinidad y Tobago: 5.013 en común) existe **una sola vez**, en la
colección Documentos del primer país que se cargue, y se **mapea** a la colección Documentos del otro (mapeo de colecciones
de DSpace). Así sale en las búsquedas de los dos países (el selector de país busca por comunidad) y una vez en la búsqueda
general, y el mapa de la home puede contar los documentos en común de cada par con la consulta `location.comm:<comunidad B>`
dentro del ámbito de la comunidad A. Sin tocar el backend.

- `openalex_prepare.py` ya no pierde esos documentos: los que están en un `--exclude-csv` (países anteriores) no entran en
  los lotes, sino en `lotes/compartidos.csv` (documento, colección de este país, y los autores e instituciones de ESTE país),
  y las personas que necesitan se crean en los lotes. **El orden de `--exclude-csv` es el orden de carga.**
- `python dspace_load.py shared out/XX-all/lotes [-v] [--limit N]`: después de cargar todos los lotes del país con `next`,
  mapea cada documento compartido a la colección del país y le enlaza sus autores e instituciones. Idempotente.
  `-v` solo muestra qué cambiaría. Comprobado en seco (1/11): en modo actualización `metadata-import` SUSTITUYE la lista
  de colecciones y la de enlaces de cada columna (lo que no se nombra se quita), así que cada fila lleva lo que el
  documento ya tiene más lo nuevo. Los autores que pasan a estar enlazados dejan de ser texto en `dc.contributor.author`.
- `purge` solo borra los ítems cuya colección propietaria es la del país, no los mapeados desde otro.

### Qué pasa si se interrumpe una carga (probado el 28/10/2026)

`metadata-import` NO es una sola transacción: guarda **de 100 en 100 filas**, en el orden del CSV. Probado con el lote 1:

| Corte | Resultado |
|---|---|
| Apagado brusco (`docker kill` de los 3 contenedores, como un corte de luz) | Quedaron guardadas exactamente las primeras 100 filas, completas (datos y relaciones), sin ítems a medias ni huérfanos; la base y el buscador coincidían. Se pierde lo que no llegó a la siguiente tanda de 100 (unos 3 min de trabajo). |
| Apagado ordenado (`docker stop` del backend; es lo que hace Docker al apagar Windows) | Igual: nada a medias. No llegó a guardarse la tanda en curso. |
| Congelar los contenedores 3 min (`docker pause`, como suspender el equipo o cerrar la tapa) | La carga siguió sola al reanudar y terminó bien (`COMPLETED`, 0 errores). Solo se alargó lo que duró la pausa. |

**Atención: tras un apagado en plena carga, el backend NO vuelve a arrancar solo.** El proceso queda `RUNNING` en la base
de datos; al iniciar, DSpace intenta marcarlo como fallido, no puede crear su registro de salida («We need at least an
eperson or a group in order to create a resource policy») y se apaga. Solución, sin tocar el código de DSpace:

1. `python dspace_load.py recover` (marca como `FAILED` los procesos que quedaron `RUNNING`; solo actúa con DSpace parado).
2. `docker start oscris-dspace` (tarda ~2 min en responder).
3. `python dspace_load.py next out/DO-all/lotes`: omite lo ya cargado (por `dc.identifier.openalex`) y sigue desde ahí.

Con un simple suspender/reanudar no hace falta nada de esto. Si el script está esperando cuando DSpace se reinicia, se
reconecta solo (espera hasta 20 min) y avisa de que el lote falló. Tras una interrupción conviene ejecutar `status DO`; si el
buscador va por detrás de la base de datos, lanzar el script `index-discovery`.

`data/` y `out/` se pueden borrar y regenerar cuando haga falta.

## Cómo se convierte cada dato

| OpenAlex | DSpace |
|---|---|
| Work (documento) | Entidad `Publication`: `dc.title`, `dc.date.issued`, `dc.type`, `dc.identifier.doi`, `dc.description.abstract`, `dc.language.iso`, `dc.publisher`, `dc.relation.ispartof` (revista), `dc.subject` (campo y subcampo de los 3 primeros temas + hasta 5 palabras clave), `dc.contributor.author` (todos los autores, hasta 100) |
| Author afiliado al país | Entidad `Person`: `person.familyName` (nombre completo), `person.identifier.orcid`, `person.affiliation.name` |
| Institution del país | Entidad `OrgUnit`: `organization.legalName`, `organization.address.addressCountry` (nombre en inglés), `organization.address.addressLocality`, `organization.identifier.ror`, `organization.url` |
| Identificador de OpenAlex | `dc.identifier.openalex` en los tres tipos (sirve para enlazar y para no duplicar) |
| Autoría / afiliación | `relation.isAuthorOfPublication`, `relation.isOrgUnitOfPublication`, `relation.isOrgUnitOfPerson` |

Notas:

- Cada persona lleva en `dc.coverage.temporal` los años en que publicó: sirve para contar cuántos investigadores publicaron
  cada año (línea de investigadores de la home) con una consulta de Solr por año.
- `dc.contributor.author` (texto) solo lleva a los autores que NO tienen ficha de Persona: los vinculados los muestra DSpace como valor virtual de la relación y, si además estuvieran como texto, saldrían dos veces.
- Los autores repetidos en un documento se quitan comparando sin tildes, mayúsculas ni puntuación (OpenAlex a veces repite
  al mismo autor, o lo escribe con y sin tildes); lo mismo con los asuntos. Los perfiles de OpenAlex con el mismo ORCID se
  unifican en una sola Persona (si ya hay una cargada con ese ORCID, se usa esa). Perfiles sin ORCID con el mismo nombre no se
  unen, porque pueden ser homónimos.
- Solo los autores afiliados al país pasan a ser `Person`. Los demás quedan como texto en el documento.
- El nombre de la persona va completo en `person.familyName` porque en nombres hispanos (dos apellidos) no se puede
  separar nombre y apellidos de forma fiable. DSpace muestra el nombre tal cual cuando falta el otro campo.
- OpenAlex no tiene proyectos de investigación ni fecha de fundación de las instituciones: esos campos quedan vacíos.
- Los archivos (PDF) no se descargan: el documento enlaza por su DOI.
- La columna `collection` lleva el HANDLE de la colección (no el UUID); `--collections colecciones-DO.json` lo rellena (sin
  esa opción quedan marcadores `@@Publication@@`...). El CSV NO lleva `dspace.entity.type`: DSpace lo pone por la colección.
- Las relaciones se escriben como `dc.identifier.openalex:https://openalex.org/A123`; `metadata-import` las resuelve
  contra ítems existentes o filas anteriores del mismo CSV (por eso las instituciones van primero, luego las personas y
  al final los documentos).
