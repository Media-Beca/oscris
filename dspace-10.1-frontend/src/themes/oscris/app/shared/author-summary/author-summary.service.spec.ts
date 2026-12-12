import { PLATFORM_ID } from '@angular/core';
import {
  fakeAsync,
  flushMicrotasks,
  TestBed,
  tick,
} from '@angular/core/testing';
import { NativeWindowService } from '@dspace/core/services/window.service';

import {
  AuthorSummary,
  BATCH_DELAY,
  OscrisAuthorSummaryService,
  toSummary,
} from './author-summary.service';

describe('OscrisAuthorSummaryService', () => {
  let fetchSpy: jasmine.Spy;
  const response = (body: any, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 500, json: () => Promise.resolve(body) });

  const createService = (platformId = 'browser') => {
    TestBed.configureTestingModule({
      providers: [
        { provide: NativeWindowService, useValue: { nativeWindow: { fetch: fetchSpy, setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms) } } },
        { provide: PLATFORM_ID, useValue: platformId },
      ],
    });
    return TestBed.inject(OscrisAuthorSummaryService);
  };

  beforeEach(() => {
    fetchSpy = jasmine.createSpy('fetch').and.returnValue(response({
      results: [
        { id: 'https://openalex.org/A1', summary_stats: { h_index: 7, i10_index: 3 },
          last_known_institutions: [{ display_name: 'Instituto Tecnológico de Santo Domingo', country_code: 'do' }] },
        // Autor fusionado: OpenAlex devuelve otro identificador del pedido (A3)
        { id: 'https://openalex.org/A999', summary_stats: { h_index: 28, i10_index: 45 }, last_known_institutions: [] },
      ],
    }));
  });

  it('should ask for all the profiles of a page in one request', fakeAsync(() => {
    const service = createService();
    const results: Record<string, AuthorSummary | null> = {};
    service.summary$('https://openalex.org/A1').subscribe((v) => results.A1 = v);
    service.summary$('A2').subscribe((v) => results.A2 = v);
    service.summary$('A3').subscribe((v) => results.A3 = v);
    tick(BATCH_DELAY);
    flushMicrotasks();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.calls.first().args[0]).toContain('filter=openalex_id:A1|A2|A3&');
    expect(fetchSpy.calls.first().args[1]).toEqual({ credentials: 'omit' });
    expect(results.A1).toEqual({ hIndex: 7, i10Index: 3, institution: 'Instituto Tecnológico de Santo Domingo', countryCode: 'DO' });
    // Sin datos (no está) y sin los datos de otro autor (fusionado)
    expect(results.A2).toBeNull();
    expect(results.A3).toBeNull();
  }));

  it('should remember the answer', fakeAsync(() => {
    const service = createService();
    service.summary$('A1').subscribe();
    tick(BATCH_DELAY);
    flushMicrotasks();
    let again: AuthorSummary | null;
    service.summary$('A1').subscribe((v) => again = v);
    tick(BATCH_DELAY);
    flushMicrotasks();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(again.hIndex).toBe(7);
  }));

  it('should emit null on errors, without an author id or on the server', fakeAsync(() => {
    fetchSpy.and.returnValue(response({}, false));
    let failed: AuthorSummary | null | undefined;
    createService().summary$('A1').subscribe((v) => failed = v);
    tick(BATCH_DELAY);
    flushMicrotasks();
    expect(failed).toBeNull();

    TestBed.resetTestingModule();
    fetchSpy.calls.reset();
    let none: AuthorSummary | null | undefined;
    createService().summary$('W123').subscribe((v) => none = v);
    expect(none).toBeNull();

    TestBed.resetTestingModule();
    let server: AuthorSummary | null | undefined;
    createService('server').summary$('A1').subscribe((v) => server = v);
    tick(BATCH_DELAY);
    expect(server).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  }));

  it('should keep missing values as null', () => {
    expect(toSummary({ summary_stats: {} })).toEqual({ hIndex: null, i10Index: null, institution: null, countryCode: null });
    expect(toSummary({ summary_stats: { h_index: 0, i10_index: 0 } }).hIndex).toBe(0);
  });
});
