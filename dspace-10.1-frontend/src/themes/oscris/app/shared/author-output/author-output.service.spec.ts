import { PLATFORM_ID } from '@angular/core';
import {
  fakeAsync,
  flushMicrotasks,
  TestBed,
} from '@angular/core/testing';
import { NativeWindowService } from '@dspace/core/services/window.service';

import {
  AuthorOutputYear,
  mergeYears,
  OscrisAuthorOutputService,
} from './author-output.service';

const groups = (pairs: [number, number][]) => ({ group_by: pairs.map(([key, count]) => ({ key: String(key), count })) });
const response = (body: any, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 503, json: () => Promise.resolve(body) });

describe('mergeYears', () => {
  it('should fill the years without publications with 0', () => {
    expect(mergeYears(new Map([[2019, 2], [2022, 1]]), new Map([[2020, 1]]))).toEqual([
      { year: 2019, open: 2, subscription: 0 },
      { year: 2020, open: 0, subscription: 1 },
      { year: 2021, open: 0, subscription: 0 },
      { year: 2022, open: 1, subscription: 0 },
    ]);
  });

  it('should keep only the most recent years', () => {
    const years = mergeYears(new Map([[1990, 1], [2026, 3]]), new Map(), 12);
    expect(years.length).toBe(12);
    expect(years[0].year).toBe(2015);
    expect(years[11]).toEqual({ year: 2026, open: 3, subscription: 0 });
  });

  it('should keep the whole history by default', () => {
    expect(mergeYears(new Map([[1990, 1], [2026, 3]]), new Map()).length).toBe(37);
  });

  it('should be empty without publications', () => {
    expect(mergeYears(new Map(), new Map())).toEqual([]);
  });
});

describe('OscrisAuthorOutputService', () => {
  let fetchSpy: jasmine.Spy;

  const createService = (platformId = 'browser') => {
    TestBed.configureTestingModule({
      providers: [
        { provide: NativeWindowService, useValue: { nativeWindow: { fetch: fetchSpy } } },
        { provide: PLATFORM_ID, useValue: platformId },
      ],
    });
    return TestBed.inject(OscrisAuthorOutputService);
  };

  beforeEach(() => {
    fetchSpy = jasmine.createSpy('fetch').and.callFake((url: string) => url.includes('is_oa:true')
      ? response(groups([[2024, 3], [2026, 2]]))
      : response(groups([[2025, 1]])));
  });

  it('should ask OpenAlex for both access types grouped by year and merge them', fakeAsync(() => {
    let result: AuthorOutputYear[] | null;
    createService().byYear$('https://openalex.org/A5047882416').subscribe((value) => result = value);
    flushMicrotasks();

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const urls = fetchSpy.calls.allArgs().map((args) => args[0]);
    expect(urls).toContain('https://api.openalex.org/works?filter=author.id:A5047882416,open_access.is_oa:true&group_by=publication_year');
    expect(urls).toContain('https://api.openalex.org/works?filter=author.id:A5047882416,open_access.is_oa:false&group_by=publication_year');
    expect(fetchSpy.calls.first().args[1]).toEqual({ credentials: 'omit' });
    expect(result).toEqual([
      { year: 2024, open: 3, subscription: 0 },
      { year: 2025, open: 0, subscription: 1 },
      { year: 2026, open: 2, subscription: 0 },
    ]);
  }));

  it('should remember the answer for the same author', fakeAsync(() => {
    const service = createService();
    service.byYear$('A1').subscribe();
    flushMicrotasks();
    service.byYear$('A1').subscribe();
    flushMicrotasks();

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  }));

  it('should emit null when OpenAlex fails, and try again later', fakeAsync(() => {
    fetchSpy.and.returnValue(response({}, false));
    const service = createService();
    let result: AuthorOutputYear[] | null | undefined;
    service.byYear$('A1').subscribe((value) => result = value);
    flushMicrotasks();
    expect(result).toBeNull();

    service.byYear$('A1').subscribe();
    flushMicrotasks();
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  }));

  it('should not ask anything without an author id or on the server', fakeAsync(() => {
    let withoutId: AuthorOutputYear[] | null | undefined;
    createService().byYear$('W123').subscribe((value) => withoutId = value);
    flushMicrotasks();
    expect(withoutId).toBeNull();

    TestBed.resetTestingModule();
    let onServer: AuthorOutputYear[] | null | undefined;
    createService('server').byYear$('A1').subscribe((value) => onServer = value);
    flushMicrotasks();
    expect(onServer).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  }));
});
