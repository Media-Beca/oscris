/**
 * OSCRIS OCV — Open Curriculum Vitae, versión legible por máquinas (JSON-LD).
 * "One CV. Open Standards. Endless Possibilities." / "Un currículum. Estándares abiertos. Infinitas posibilidades."
 *
 * OCV no es un formato nuevo desde cero: es un perfil de aplicación de estándares abiertos ya existentes
 * (schema.org en JSON-LD, ORCID, ROR, DOI y el vocabulario COAR de derechos de acceso). Solo los datos que schema.org
 * no cubre usan el espacio de nombres `ocv:`. Especificación: docs/ocv/README.md del repositorio de OSCRIS.
 */

export const OCV_VERSION = '0.1';
export const OCV_NAMESPACE = 'https://github.com/Media-Beca/oscris/blob/main/docs/ocv/README.md#';
export const OCV_SPEC_URL = `https://github.com/Media-Beca/oscris/blob/main/docs/ocv/README.md`;
export const OCV_NAME = 'OSCRIS OCV — Open Curriculum Vitae';
export const OCV_MOTTO = { en: 'One CV. Open Standards. Endless Possibilities.', es: 'Un currículum. Estándares abiertos. Infinitas posibilidades.' };

/** Vocabulario COAR de derechos de acceso (https://vocabularies.coar-repositories.org/access_rights/) */
export const COAR_ACCESS = {
  open: 'http://purl.org/coar/access_right/c_abf2',
  /** "metadata only access": solo los metadatos son abiertos (por suscripción) */
  metadataOnly: 'http://purl.org/coar/access_right/c_14cb',
};

export interface OcvAffiliation {
  name: string;
  role: string | null;
  start: number | null;
  end: number | null;
  current: boolean;
  ror?: string | null;
  ringgold?: string | null;
  country?: string | null;
}

export interface OcvWork {
  title: string;
  year: number | null;
  authors: string[];
  source: string | null;
  doi: string | null;
  openalexId: string | null;
  /** true acceso abierto, false por suscripción, null desconocido */
  openAccess: boolean | null;
  url: string | null;
}

export interface OcvInput {
  name: string;
  givenName: string | null;
  familyName: string | null;
  jobTitle: string | null;
  description: string | null;
  keywords: string[];
  email: string | null;
  orcid: string | null;
  scholarId: string | null;
  openalexId: string | null;
  profileUrl: string;
  affiliations: OcvAffiliation[];
  affiliationsSource: 'orcid' | 'openalex' | 'oscris' | null;
  works: OcvWork[];
  worksTotal: number;
  documentsCount: number;
  output: { open: number, subscription: number, from: number, to: number } | null;
  generatedAt: Date;
  language: string;
}

const compact = <T>(values: (T | null | undefined | false | '')[]): T[] => values.filter(Boolean) as T[];

/** Documento OCV en JSON-LD (schema.org Person con su trayectoria, obras e indicadores) */
export function buildOcv(input: OcvInput): Record<string, unknown> {
  const doi = (value: string) => value.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
  return {
    '@context': [
      'https://schema.org',
      { ocv: OCV_NAMESPACE },
    ],
    '@type': 'Person',
    '@id': input.orcid ? `https://orcid.org/${input.orcid}` : input.profileUrl,
    'ocv:version': OCV_VERSION,
    'ocv:conformsTo': OCV_SPEC_URL,
    name: input.name,
    givenName: input.givenName ?? undefined,
    familyName: input.familyName ?? undefined,
    jobTitle: input.jobTitle ?? undefined,
    description: input.description ?? undefined,
    email: input.email ?? undefined,
    knowsAbout: input.keywords.length ? input.keywords : undefined,
    url: input.profileUrl,
    identifier: compact([
      input.orcid && { '@type': 'PropertyValue', propertyID: 'ORCID', value: input.orcid, url: `https://orcid.org/${input.orcid}` },
      input.openalexId && { '@type': 'PropertyValue', propertyID: 'OpenAlex', value: input.openalexId, url: `https://openalex.org/${input.openalexId}` },
      input.scholarId && { '@type': 'PropertyValue', propertyID: 'GoogleScholar', value: input.scholarId, url: `https://scholar.google.com/citations?user=${input.scholarId}` },
    ]),
    sameAs: compact([
      input.orcid && `https://orcid.org/${input.orcid}`,
      input.openalexId && `https://openalex.org/${input.openalexId}`,
      input.scholarId && `https://scholar.google.com/citations?user=${input.scholarId}`,
    ]),
    // Patrón Role de schema.org: cada etapa es un EmployeeRole con fechas y cargo que envuelve a la organización
    worksFor: input.affiliations.map((a) => ({
      '@type': 'EmployeeRole',
      roleName: a.role ?? undefined,
      startDate: a.start ? String(a.start) : undefined,
      endDate: !a.current && a.end ? String(a.end) : undefined,
      'ocv:current': a.current,
      worksFor: {
        '@type': 'Organization',
        '@id': a.ror ?? undefined,
        name: a.name,
        address: a.country ? { '@type': 'PostalAddress', addressCountry: a.country } : undefined,
        identifier: compact([
          a.ror && { '@type': 'PropertyValue', propertyID: 'ROR', value: a.ror },
          a.ringgold && { '@type': 'PropertyValue', propertyID: 'Ringgold', value: a.ringgold },
        ]),
      },
    })),
    'ocv:affiliationsSource': input.affiliationsSource ?? undefined,
    'ocv:works': input.works.map((w) => ({
      '@type': 'ScholarlyArticle',
      '@id': w.doi ? `https://doi.org/${doi(w.doi)}` : (w.url ?? undefined),
      name: w.title,
      datePublished: w.year ? String(w.year) : undefined,
      author: w.authors.map((name) => ({ '@type': 'Person', name })),
      isPartOf: w.source ? { '@type': 'Periodical', name: w.source } : undefined,
      identifier: compact([
        w.doi && { '@type': 'PropertyValue', propertyID: 'DOI', value: doi(w.doi) },
        w.openalexId && { '@type': 'PropertyValue', propertyID: 'OpenAlex', value: w.openalexId },
      ]),
      url: w.url ?? undefined,
      isAccessibleForFree: w.openAccess ?? undefined,
      'ocv:accessRights': w.openAccess === null ? undefined : (w.openAccess ? COAR_ACCESS.open : COAR_ACCESS.metadataOnly),
    })),
    'ocv:worksTotal': input.worksTotal,
    'ocv:indicators': {
      'ocv:documentsInOscris': input.documentsCount,
      ...(input.output ? {
        'ocv:openAccessWorks': input.output.open,
        'ocv:subscriptionWorks': input.output.subscription,
        'ocv:period': `${input.output.from}/${input.output.to}`,
        'ocv:indicatorsSource': 'OpenAlex',
      } : {}),
    },
    'ocv:generatedBy': { '@type': 'SoftwareApplication', name: 'OSCRIS', url: 'https://oscris.oscaribbean.org' },
    dateCreated: input.generatedAt.toISOString(),
    inLanguage: input.language,
  };
}

/** Serializa sin las claves vacías (undefined) */
export function serializeOcv(document: Record<string, unknown>): string {
  return JSON.stringify(document, (_key, value) => (Array.isArray(value) && value.length === 0 ? undefined : value), 2);
}

/** Nombre del archivo: OCV-Nombre-Apellido.jsonld */
export function ocvFileName(name: string): string {
  const slug = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `OCV-${slug || 'OSCRIS'}.jsonld`;
}
