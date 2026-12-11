import { PLATFORM_ID } from '@angular/core';
import {
  fakeAsync,
  flushMicrotasks,
  TestBed,
} from '@angular/core/testing';
import { NativeWindowService } from '@dspace/core/services/window.service';

import {
  addRor,
  Affiliation,
  formatPeriod,
  OscrisAffiliationsService,
  parseOpenAlexAffiliations,
  parseOrcidEmployments,
  sortAffiliations,
} from './affiliations.service';

const employment = (name: string, role: string | null, start: number | null, end: number | null) => ({
  summaries: [{
    'employment-summary': {
      organization: { name },
      'role-title': role,
      'department-name': null,
      'start-date': start ? { year: { value: String(start) } } : null,
      'end-date': end ? { year: { value: String(end) } } : null,
    },
  }],
});

const orcidBody = {
  'affiliation-group': [
    employment('Instituto Tecnológico de Santo Domingo', 'Coordinadora Académica', 2020, null),
    employment('Universidad del Caribe', 'Vicerrectora', 2017, 2020),
    employment('Universidad Iberoamericana', 'Docente', 2010, 2016),
  ],
};

const openalexBody = {
  last_known_institutions: [{ id: 'https://openalex.org/I1' }],
  affiliations: [
    { institution: { id: 'https://openalex.org/I1', display_name: 'INTEC' }, years: [2026, 2024, 2021] },
    { institution: { id: 'https://openalex.org/I2', display_name: 'PUCMM' }, years: [2017, 2015] },
  ],
};

const response = (body: any, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 500, json: () => Promise.resolve(body) });

describe('affiliations parsing', () => {
  it('should read ORCID employments with role, start and end, open-ended as current', () => {
    expect(parseOrcidEmployments(orcidBody)).toEqual([
      jasmine.objectContaining({ name: 'Instituto Tecnológico de Santo Domingo', role: 'Coordinadora Académica', start: 2020, end: null, current: true, source: 'orcid' }),
      jasmine.objectContaining({ name: 'Universidad del Caribe', role: 'Vicerrectora', start: 2017, end: 2020, current: false, source: 'orcid' }),
      jasmine.objectContaining({ name: 'Universidad Iberoamericana', role: 'Docente', start: 2010, end: 2016, current: false, source: 'orcid' }),
    ]);
  });

  it('should derive OpenAlex periods from the publication years and mark the last known institution as current', () => {
    expect(parseOpenAlexAffiliations(openalexBody, 2026)).toEqual([
      jasmine.objectContaining({ name: 'INTEC', role: null, start: 2021, end: null, current: true, source: 'openalex' }),
      jasmine.objectContaining({ name: 'PUCMM', role: null, start: 2015, end: 2017, current: false, source: 'openalex' }),
    ]);
  });

  it('should not call current an institution with old publications even if it is the last known', () => {
    expect(parseOpenAlexAffiliations(openalexBody, 2030)[0]).toEqual(jasmine.objectContaining({ current: false, end: 2026 }));
  });

  it('should add the ROR from OpenAlex only with the same country and a matching name', () => {
    const fromOrcid: Affiliation[] = [
      { name: 'Instituto Tecnológico de Santo Domingo', role: null, start: 2020, end: null, current: true, source: 'orcid', country: 'DO' },
      { name: 'Universidad del Caribe', role: null, start: 2017, end: 2020, current: false, source: 'orcid', country: 'DO' },
      { name: 'Pontificia Universidad Catolica Madre y Maestra - Campus Santo Domingo', role: null, start: 2014, end: 2017, current: false, source: 'orcid', country: 'DO' },
      { name: 'Universidad Iberoamericana', role: null, start: 2010, end: 2016, current: false, source: 'orcid', country: 'DO' },
    ];
    const fromOpenAlex: Affiliation[] = [
      { name: 'Instituto Tecnológico de Santo Domingo', role: null, start: 2021, end: null, current: true, source: 'openalex', ror: 'https://ror.org/047st1n79', country: 'DO' },
      { name: 'Universidad del Caribe (UNICARIBE)', role: null, start: 2018, end: 2021, current: false, source: 'openalex', ror: 'https://ror.org/008syg534', country: 'DO' },
      { name: 'Universidad del Caribe', role: null, start: 2019, end: 2020, current: false, source: 'openalex', ror: 'https://ror.org/04hm3y828', country: 'MX' },
      { name: 'Pontificia Universidad Católica Madre y Maestra', role: null, start: 2015, end: 2017, current: false, source: 'openalex', ror: 'https://ror.org/02m457w49', country: 'DO' },
    ];

    expect(addRor(fromOrcid, fromOpenAlex).map((a) => a.ror ?? null)).toEqual([
      'https://ror.org/047st1n79', 'https://ror.org/008syg534', 'https://ror.org/02m457w49', null,
    ]);
  });

  it('should read the ORCID disambiguated organization (Ringgold or ROR) and country', () => {
    const body = { 'affiliation-group': [{ summaries: [{ 'employment-summary': {
      organization: { name: 'INTEC', address: { country: 'DO' }, 'disambiguated-organization': { 'disambiguation-source': 'RINGGOLD', 'disambiguated-organization-identifier': '37543' } },
      'start-date': { year: { value: '2020' } }, 'end-date': null,
    } }] }, { summaries: [{ 'employment-summary': {
      organization: { name: 'Other', 'disambiguated-organization': { 'disambiguation-source': 'ROR', 'disambiguated-organization-identifier': 'https://ror.org/abc123' } },
      'start-date': { year: { value: '2010' } }, 'end-date': { year: { value: '2012' } },
    } }] }] };

    const [intec, other] = parseOrcidEmployments(body);
    expect(intec).toEqual(jasmine.objectContaining({ ringgold: '37543', ror: null, country: 'DO' }));
    expect(other).toEqual(jasmine.objectContaining({ ror: 'https://ror.org/abc123', ringgold: null }));
  });

  it('should put current affiliations first, then the most recent', () => {
    const list: Affiliation[] = [
      { name: 'Old', role: null, start: 2000, end: 2005, current: false, source: 'orcid' },
      { name: 'Now', role: null, start: 2020, end: null, current: true, source: 'orcid' },
      { name: 'Recent', role: null, start: 2015, end: 2019, current: false, source: 'orcid' },
    ];
    expect(sortAffiliations(list).map((a) => a.name)).toEqual(['Now', 'Recent', 'Old']);
  });

  it('should format periods', () => {
    const base: Affiliation = { name: 'X', role: null, start: 2020, end: null, current: true, source: 'orcid' };
    expect(formatPeriod(base, 'actualidad')).toBe('2020 – actualidad');
    expect(formatPeriod({ ...base, end: 2023, current: false }, 'actualidad')).toBe('2020 – 2023');
    expect(formatPeriod({ ...base, end: 2020, current: false }, 'actualidad')).toBe('2020');
    expect(formatPeriod({ ...base, start: null }, 'actualidad')).toBe('actualidad');
    expect(formatPeriod({ ...base, start: null, current: false }, 'actualidad')).toBe('');
  });
});

describe('OscrisAffiliationsService', () => {
  let fetchSpy: jasmine.Spy;

  const createService = (platformId = 'browser') => {
    TestBed.configureTestingModule({
      providers: [
        { provide: NativeWindowService, useValue: { nativeWindow: { fetch: fetchSpy } } },
        { provide: PLATFORM_ID, useValue: platformId },
      ],
    });
    return TestBed.inject(OscrisAffiliationsService);
  };
  const run = (service: OscrisAffiliationsService, orcid: string | null, openalex: string | null) => {
    let result: Affiliation[] | null | undefined;
    service.byPerson$(orcid, openalex).subscribe((value) => result = value);
    flushMicrotasks();
    return result;
  };

  beforeEach(() => {
    fetchSpy = jasmine.createSpy('fetch').and.callFake((url: string) => response(url.includes('orcid') ? orcidBody : openalexBody));
  });

  it('should prefer ORCID and use OpenAlex only to complete the ROR', fakeAsync(() => {
    const result = run(createService(), '0000-0002-3778-9039', 'A1');

    expect(result.map((a) => a.source)).toEqual(['orcid', 'orcid', 'orcid']);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.calls.first().args[0]).toBe('https://pub.orcid.org/v3.0/0000-0002-3778-9039/employments');
    expect(fetchSpy.calls.first().args[1]).toEqual({ credentials: 'omit', headers: { Accept: 'application/json' } });
  }));

  it('should keep the ORCID career when OpenAlex fails', fakeAsync(() => {
    fetchSpy.and.callFake((url: string) => url.includes('orcid') ? response(orcidBody) : response({}, false));
    const result = run(createService(), '0000-0002-3778-9039', 'A1');

    expect(result.length).toBe(3);
  }));

  it('should fall back to OpenAlex when ORCID has no employments or fails', fakeAsync(() => {
    fetchSpy.and.callFake((url: string) => url.includes('orcid') ? response({}, false) : response(openalexBody));
    const result = run(createService(), 'https://orcid.org/0000-0002-3778-9039', 'https://openalex.org/A1');

    expect(result.map((a) => a.name)).toEqual(['INTEC', 'PUCMM']);
    expect(fetchSpy.calls.mostRecent().args[0]).toContain('/authors/A1?select=affiliations,last_known_institutions');
  }));

  it('should emit null when every source fails, and an empty list when they have nothing', fakeAsync(() => {
    fetchSpy.and.returnValue(response({}, false));
    expect(run(createService(), '0000-0002-3778-9039', 'A1')).toBeNull();

    TestBed.resetTestingModule();
    fetchSpy.and.returnValue(response({}));
    expect(run(createService(), '0000-0002-3778-9039', 'A1')).toEqual([]);
  }));

  it('should not ask anything without identifiers or on the server', fakeAsync(() => {
    expect(run(createService(), null, null)).toBeNull();
    TestBed.resetTestingModule();
    expect(run(createService('server'), '0000-0002-3778-9039', 'A1')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  }));
});
