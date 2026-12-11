import {
  buildOcv,
  COAR_ACCESS,
  OCV_SPEC_URL,
  OCV_VERSION,
  ocvFileName,
  OcvInput,
  serializeOcv,
} from './ocv';

const input = (): OcvInput => ({
  name: 'Jeanette Martina Chaljub Hasbún',
  givenName: null,
  familyName: 'Jeanette Martina Chaljub Hasbún',
  jobTitle: null,
  description: null,
  keywords: ['Educación'],
  email: null,
  orcid: '0000-0002-3778-9039',
  scholarId: 'Lx3bgJgAAAAJ',
  openalexId: 'A5047882416',
  profileUrl: 'https://oscris.oscaribbean.org/handle/123456789/2648',
  affiliations: [
    { name: 'Instituto Tecnológico de Santo Domingo', role: 'Coordinadora', start: 2020, end: null, current: true,
      ror: 'https://ror.org/047st1n79', ringgold: '37543', country: 'DO' },
    { name: 'Universidad Iberoamericana', role: 'Docente', start: 2010, end: 2016, current: false, country: 'DO' },
  ],
  affiliationsSource: 'orcid',
  works: [
    { title: 'Open work', year: 2024, authors: ['A', 'B'], source: 'Journal', doi: 'https://doi.org/10.1/abc', openalexId: 'W1', openAccess: true, url: null },
    { title: 'Closed work', year: 2019, authors: ['A'], source: null, doi: null, openalexId: null, openAccess: false, url: 'https://oscris.oscaribbean.org/handle/1/2' },
    { title: 'Unknown', year: null, authors: [], source: null, doi: null, openalexId: null, openAccess: null, url: null },
  ],
  worksTotal: 3,
  documentsCount: 19,
  output: { open: 18, subscription: 3, from: 2015, to: 2026 },
  generatedAt: new Date('2026-12-11T12:00:00Z'),
  language: 'es',
});

describe('OCV (JSON-LD)', () => {
  it('should describe the person with schema.org and the OCV version', () => {
    const doc: any = buildOcv(input());

    expect(doc['@context']).toEqual(['https://schema.org', { ocv: jasmine.stringMatching(/docs\/ocv\/README\.md#$/) }]);
    expect(doc['@type']).toBe('Person');
    expect(doc['@id']).toBe('https://orcid.org/0000-0002-3778-9039');
    expect(doc['ocv:version']).toBe(OCV_VERSION);
    expect(doc['ocv:conformsTo']).toBe(OCV_SPEC_URL);
    expect(doc.sameAs).toEqual([
      'https://orcid.org/0000-0002-3778-9039',
      'https://openalex.org/A5047882416',
      'https://scholar.google.com/citations?user=Lx3bgJgAAAAJ',
    ]);
    expect(doc.identifier.map((i: any) => i.propertyID)).toEqual(['ORCID', 'OpenAlex', 'GoogleScholar']);
  });

  it('should express the career as EmployeeRole with dates and ROR', () => {
    const [current, past]: any[] = buildOcv(input()).worksFor as any[];

    expect(current).toEqual(jasmine.objectContaining({ '@type': 'EmployeeRole', roleName: 'Coordinadora', startDate: '2020', 'ocv:current': true }));
    expect(current.endDate).toBeUndefined();
    expect(current.worksFor['@id']).toBe('https://ror.org/047st1n79');
    expect(current.worksFor.identifier).toEqual([
      { '@type': 'PropertyValue', propertyID: 'ROR', value: 'https://ror.org/047st1n79' },
      { '@type': 'PropertyValue', propertyID: 'Ringgold', value: '37543' },
    ]);
    expect(current.worksFor.address).toEqual({ '@type': 'PostalAddress', addressCountry: 'DO' });
    expect(past).toEqual(jasmine.objectContaining({ startDate: '2010', endDate: '2016', 'ocv:current': false }));
  });

  it('should list works with DOI and COAR access rights', () => {
    const works: any[] = buildOcv(input())['ocv:works'] as any[];

    expect(works[0]['@id']).toBe('https://doi.org/10.1/abc');
    expect(works[0].identifier[0]).toEqual({ '@type': 'PropertyValue', propertyID: 'DOI', value: '10.1/abc' });
    expect(works[0].isAccessibleForFree).toBeTrue();
    expect(works[0]['ocv:accessRights']).toBe(COAR_ACCESS.open);
    expect(works[1]['@id']).toBe('https://oscris.oscaribbean.org/handle/1/2');
    expect(works[1]['ocv:accessRights']).toBe(COAR_ACCESS.metadataOnly);
    expect(works[2]['ocv:accessRights']).toBeUndefined();
    expect(works[2].isAccessibleForFree).toBeUndefined();
  });

  it('should serialize valid JSON without empty values', () => {
    const json = serializeOcv(buildOcv(input()));
    const parsed = JSON.parse(json);

    expect(parsed.jobTitle).toBeUndefined();
    expect(parsed['ocv:works'][2].identifier).toBeUndefined();
    expect(parsed['ocv:indicators']).toEqual({
      'ocv:documentsInOscris': 19, 'ocv:openAccessWorks': 18, 'ocv:subscriptionWorks': 3, 'ocv:period': '2015/2026', 'ocv:indicatorsSource': 'OpenAlex',
    });
    expect(parsed.dateCreated).toBe('2026-12-11T12:00:00.000Z');
  });

  it('should build a file name without accents', () => {
    expect(ocvFileName('Jeanette Chaljub Hasbún')).toBe('OCV-Jeanette-Chaljub-Hasbun.jsonld');
  });
});
