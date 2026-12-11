# OSCRIS OCV — Open Curriculum Vitae

> **Un currículum. Estándares abiertos. Infinitas posibilidades.**
> *One CV. Open Standards. Endless Possibilities.*

| | |
|---|---|
| **Versión** | 0.1 (borrador) |
| **Estado** | En uso en OSCRIS — Open Science Caribbean Research Information System |
| **Fecha** | 2026-12-11 |
| **Esquema** | [`ocv-0.1.schema.json`](ocv-0.1.schema.json) (JSON Schema 2020-12) |
| **Ejemplo** | [`examples/ejemplo-ocv-0.1.jsonld`](examples/ejemplo-ocv-0.1.jsonld) (investigadora ficticia) |
| **Licencia de la especificación** | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es) |
| **Implementación de referencia** | `dspace-10.1-frontend/src/themes/oscris/app/shared/researcher-cv/ocv.ts` |

## 1. Propósito

OCV es el currículum de investigación de OSCRIS: **un único currículum** que se genera a partir de datos abiertos y
verificables, y que puede leerlo una persona (PDF) o un sistema (JSON-LD), sin volver a escribir la información para
cada convocatoria, repositorio o institución.

OCV **no es un formato nuevo desde cero**. Es un *perfil de aplicación*: un acuerdo sobre cómo combinar estándares
que ya existen y que la comunidad científica ya usa:

| Necesidad | Estándar |
|---|---|
| Estructura y formato legible por máquinas | [schema.org](https://schema.org) en [JSON-LD 1.1](https://www.w3.org/TR/json-ld11/) |
| Identidad del investigador | [ORCID](https://orcid.org) |
| Identidad de las instituciones | [ROR](https://ror.org) (y Ringgold cuando es lo único que hay) |
| Identidad de las obras | [DOI](https://www.doi.org) y [OpenAlex](https://openalex.org) |
| Derechos de acceso | [Vocabulario COAR Access Rights](https://vocabularies.coar-repositories.org/access_rights/) |
| Países | ISO 3166-1 alfa-2 |

Solo lo que schema.org no cubre usa el espacio de nombres propio `ocv:`.

## 2. Principios

1. **Abierto**: especificación con licencia CC BY 4.0; datos de fuentes abiertas; sin dependencias propietarias.
2. **Identificadores persistentes primero**: cada persona, institución y obra se identifica con ORCID, ROR o DOI cuando existen.
3. **Procedencia explícita**: cada bloque indica de dónde salen sus datos (ORCID, OpenAlex, OSCRIS).
4. **Una fuente, varias vistas**: el PDF y el JSON-LD se generan de los mismos datos y dicen lo mismo.
5. **Evaluación responsable**: alineado con [DORA](https://sfdora.org) y [CoARA](https://coara.eu); los indicadores son contexto, no un ranking.
6. **Interoperable**: pensado para traducirse a los formatos nacionales y regionales (ver §7), no para sustituirlos.

## 3. Formatos

| Formato | Uso | Tipo MIME | Extensión |
|---|---|---|---|
| OCV JSON-LD | Sistemas, repositorios, convocatorias, archivo | `application/ld+json` | `.jsonld` |
| OCV PDF | Lectura, impresión, adjuntos | `application/pdf` | `.pdf` |

El PDF lleva la marca «OSCRIS OCV · Open Curriculum Vitae», la versión, el lema y un enlace a esta especificación.

## 4. Modelo de datos (JSON-LD)

Un documento OCV es un objeto `Person` de schema.org.

### 4.1 Contexto e identidad

```json
{
  "@context": ["https://schema.org", { "ocv": "https://github.com/Media-Beca/oscris/blob/main/docs/ocv/README.md#" }],
  "@type": "Person",
  "@id": "https://orcid.org/0000-0000-0000-0000",
  "ocv:version": "0.1",
  "ocv:conformsTo": "https://github.com/Media-Beca/oscris/blob/main/docs/ocv/README.md"
}
```

| Campo | Obligatorio | Descripción |
|---|---|---|
| `@id` | Sí | ORCID en forma de URL si existe; si no, la URL del perfil en OSCRIS. |
| `ocv:version` | Sí | Versión de OCV (`"0.1"`). |
| `ocv:conformsTo` | Recomendado | URL de esta especificación. |
| `name` | Sí | Nombre completo para mostrar. |
| `givenName`, `familyName` | No | Nombre y apellidos, si se conocen por separado. |
| `jobTitle`, `description`, `email` | No | Cargo, resumen y correo público. |
| `knowsAbout` | No | Áreas y palabras clave. |
| `url` | Sí | Perfil en OSCRIS. |
| `identifier` | Recomendado | Lista de `PropertyValue` (`ORCID`, `OpenAlex`, `GoogleScholar`...). |
| `sameAs` | Recomendado | URL de los mismos identificadores. |

### 4.2 Trayectoria institucional

Se expresa con el [patrón Role](https://schema.org/Role) de schema.org: cada etapa es un `EmployeeRole` con cargo y
fechas que envuelve a la `Organization`.

```json
"worksFor": [{
  "@type": "EmployeeRole",
  "roleName": "Profesora investigadora",
  "startDate": "2019",
  "ocv:current": true,
  "worksFor": {
    "@type": "Organization",
    "@id": "https://ror.org/000000000",
    "name": "Universidad Ejemplo del Caribe",
    "address": { "@type": "PostalAddress", "addressCountry": "DO" },
    "identifier": [{ "@type": "PropertyValue", "propertyID": "ROR", "value": "https://ror.org/000000000" }]
  }
}],
"ocv:affiliationsSource": "orcid"
```

| Campo | Descripción |
|---|---|
| `startDate`, `endDate` | Año (`AAAA`) o fecha (`AAAA-MM`, `AAAA-MM-DD`). Una etapa vigente **no** lleva `endDate`. |
| `ocv:current` | `true` si la etapa sigue vigente («actualidad»). |
| `worksFor.@id` | ROR de la institución, si se conoce. |
| `ocv:affiliationsSource` | `orcid` (empleos declarados por el investigador), `openalex` (años con publicaciones en la institución) u `oscris` (instituciones vinculadas, sin fechas). |

**Regla de identificación de instituciones**: el ROR se toma de ORCID cuando ORCID lo da; si ORCID usa otro
identificador (Ringgold), se completa con el ROR de OpenAlex **solo** si coinciden el país y el nombre, y si hay una
única candidata. Ante la duda no se asigna ningún ROR.

### 4.3 Obras

```json
"ocv:works": [{
  "@type": "ScholarlyArticle",
  "@id": "https://doi.org/10.0000/example.2025.001",
  "name": "Coral reef recovery after bleaching events in the Caribbean",
  "datePublished": "2025",
  "author": [{ "@type": "Person", "name": "Ana María Pérez Rosario" }],
  "isPartOf": { "@type": "Periodical", "name": "Journal of Caribbean Marine Science" },
  "identifier": [{ "@type": "PropertyValue", "propertyID": "DOI", "value": "10.0000/example.2025.001" }],
  "isAccessibleForFree": true,
  "ocv:accessRights": "http://purl.org/coar/access_right/c_abf2"
}],
"ocv:worksTotal": 2
```

| Campo | Descripción |
|---|---|
| `@id` | DOI en forma de URL; si no hay, la ficha del documento en OSCRIS. |
| `isAccessibleForFree` | `true` acceso abierto, `false` por suscripción; ausente si no se sabe. |
| `ocv:accessRights` | URI COAR: `c_abf2` acceso abierto; `c_14cb` solo metadatos (por suscripción). Admite también `c_16ec` (restringido) y `c_f1cf` (embargado). |
| `ocv:worksTotal` | Total de obras del investigador en OSCRIS (la lista puede estar limitada a las más recientes; OSCRIS incluye hasta 500). |

### 4.4 Indicadores

```json
"ocv:indicators": {
  "ocv:documentsInOscris": 2,
  "ocv:openAccessWorks": 1,
  "ocv:subscriptionWorks": 1,
  "ocv:period": "2021/2025",
  "ocv:indicatorsSource": "OpenAlex"
}
```

Los indicadores describen la producción; no la valoran. Siempre llevan su fuente y su periodo.

### 4.5 Metadatos del documento

| Campo | Descripción |
|---|---|
| `ocv:generatedBy` | Sistema que generó el documento (`SoftwareApplication`). |
| `dateCreated` | Fecha y hora de generación (ISO 8601). |
| `inLanguage` | Idioma de la interfaz con que se generó (`es`, `en`...). |

## 5. Conformidad

| Nivel | Requisitos |
|---|---|
| **OCV Básico** | Campos obligatorios de §4.1 y valida con `ocv-0.1.schema.json`. |
| **OCV Completo** | Básico + `identifier` con ORCID + trayectoria con fechas (§4.2) + obras con DOI cuando existan y derechos de acceso COAR (§4.3). |

Validar un documento:

```bash
npx ajv-cli validate --spec=draft2020 -c ajv-formats -s docs/ocv/ocv-0.1.schema.json -d mi-ocv.jsonld
```

## 6. Acceso y privacidad en OSCRIS

- El CV se compone solo con **datos públicos** del perfil y de fuentes abiertas (ORCID público, OpenAlex).
- La descarga en OSCRIS requiere una cuenta con **correo institucional verificado** (no se admiten proveedores
  gratuitos ni temporales). Es una condición de uso de la plataforma, no una medida de protección de datos privados.
- El correo del investigador solo aparece si su perfil lo publica.

## 7. Equivalencias (preliminar)

Correspondencia orientativa por secciones con otros formatos de CV de investigación. **Es un borrador**: la
correspondencia campo a campo se publicará en versiones posteriores, validada con cada norma oficial.

| OCV 0.1 | CVN (FECYT, España) | CvLAC / Lattes (ScienTI) | Europass | ORCID |
|---|---|---|---|---|
| Identidad (`name`, `identifier`) | Datos personales e identificadores | Datos generales | Información personal | Biografía, identificadores externos |
| Trayectoria (`worksFor`) | Situación profesional actual y anterior | Experiencia profesional | Experiencia laboral | *Employment* |
| Obras (`ocv:works`) | Producción científica (publicaciones) | Producción bibliográfica | Publicaciones | *Works* |
| Acceso abierto (`ocv:accessRights`) | Acceso abierto (vocabulario COAR) | — | — | — |
| Áreas (`knowsAbout`) | Líneas de investigación | Líneas de investigación | Competencias | *Keywords* |
| Indicadores (`ocv:indicators`) | Indicadores generales de calidad | — | — | — |

## 8. Hoja de ruta

| Versión | Contenido previsto |
|---|---|
| 0.1 | Identidad, trayectoria con fechas, obras con acceso abierto, indicadores, PDF y JSON-LD. |
| 0.2 | Formación académica (ORCID *educations*), proyectos y financiación, premios. |
| 0.3 | Equivalencias campo a campo con CVN, CvLAC/Lattes y Europass; exportación a esos formatos. |
| 1.0 | Estabilización, contexto JSON-LD propio publicado en un dominio permanente, gobernanza abierta. |

## 9. Gobernanza y versiones

- Las versiones siguen el esquema `MAYOR.MENOR`. Las versiones `0.x` pueden cambiar sin compatibilidad hacia atrás.
- Los cambios se proponen mediante *issues* y *pull requests* en el repositorio de OSCRIS.
- Cada versión publica su esquema (`ocv-<versión>.schema.json`) y al menos un ejemplo válido.

## 10. Nombre y marca

«OSCRIS OCV — Open Curriculum Vitae» y el lema son nombres de la iniciativa OSCRIS. Se usa siempre con el
prefijo «OSCRIS» para distinguirlo de proyectos homónimos (p. ej. la biblioteca de visión artificial OpenCV o el
servicio comercial OneCV), con los que no tiene relación.

## Historial

| Versión | Fecha | Cambios |
|---|---|---|
| 0.1 | 2026-12-11 | Primera versión: perfil de aplicación sobre schema.org, ORCID, ROR, DOI y COAR; PDF y JSON-LD en OSCRIS. |
