import { PLATFORM_ID } from '@angular/core';
import {
  fakeAsync,
  flushMicrotasks,
  TestBed,
} from '@angular/core/testing';
import { NativeWindowService } from '@dspace/core/services/window.service';

import {
  CitationMetrics,
  computeMetrics,
  hIndexOf,
  i10IndexOf,
  OscrisCitationsService,
} from './citations.service';

const work = (total: number, byYear: Record<number, number> = {}) => ({
  cited_by_count: total,
  counts_by_year: Object.entries(byYear).map(([year, count]) => ({ year: Number(year), cited_by_count: count })),
});
const author = {
  works_count: 4, cited_by_count: 60, summary_stats: { h_index: 3, i10_index: 2 },
  counts_by_year: [{ year: 2019, cited_by_count: 5 }, { year: 2022, cited_by_count: 20 }, { year: 2026, cited_by_count: 15 }],
};
const works = [work(30, { 2019: 5, 2022: 10, 2026: 5 }), work(20, { 2022: 10, 2026: 5 }), work(8, { 2026: 5 }), work(2)];

describe('citation indexes', () => {
  it('should compute the h-index like Google Scholar', () => {
    expect(hIndexOf([10, 8, 5, 4, 3])).toBe(4);
    expect(hIndexOf([25, 8, 5, 3, 3])).toBe(3);
    expect(hIndexOf([0, 0])).toBe(0);
    expect(hIndexOf([])).toBe(0);
  });

  it('should count works with at least 10 citations for the i10-index', () => {
    expect(i10IndexOf([10, 9, 30, 0])).toBe(2);
  });

  it('should compute total and recent metrics (last 5 years) and citations per year', () => {
    const m = computeMetrics(author, works, 2026);

    expect(m.since).toBe(2021);
    expect(m.citations).toEqual({ total: 60, recent: 35 });
    // Totales: [30, 20, 8, 2] -> h 3, i10 2. Recientes (2021+): [15, 15, 5, 0] -> h 3, i10 2
    expect(m.hIndex).toEqual({ total: 3, recent: 3 });
    expect(m.i10Index).toEqual({ total: 2, recent: 2 });
    expect(m.byYear.length).toBe(8);
    expect(m.byYear[0]).toEqual({ year: 2019, count: 5 });
    expect(m.byYear[1]).toEqual({ year: 2020, count: 0 });
    expect(m.byYear[7]).toEqual({ year: 2026, count: 15 });
  });

  it('should use the OpenAlex totals when the author has more works than were read', () => {
    const m = computeMetrics({ ...author, works_count: 5000, summary_stats: { h_index: 40, i10_index: 120 } }, works, 2026);

    expect(m.hIndex.total).toBe(40);
    expect(m.i10Index.total).toBe(120);
    expect(m.worksConsidered).toBe(4);
  });
});

describe('OscrisCitationsService', () => {
  let fetchSpy: jasmine.Spy;
  const response = (body: any, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 500, json: () => Promise.resolve(body) });

  const createService = (platformId = 'browser') => {
    TestBed.configureTestingModule({
      providers: [
        { provide: NativeWindowService, useValue: { nativeWindow: { fetch: fetchSpy } } },
        { provide: PLATFORM_ID, useValue: platformId },
      ],
    });
    return TestBed.inject(OscrisCitationsService);
  };
  const run = (service: OscrisCitationsService, id: string | null) => {
    let result: CitationMetrics | null | undefined;
    service.metrics$(id).subscribe((value) => result = value);
    flushMicrotasks();
    return result;
  };

  beforeEach(() => {
    fetchSpy = jasmine.createSpy('fetch').and.callFake((url: string) => response(url.includes('/authors/') ? author : { results: works }));
  });

  it('should read the author and its most cited works, without credentials', fakeAsync(() => {
    const result = run(createService(), 'https://openalex.org/A5047882416');

    expect(result.citations.total).toBe(60);
    const urls = fetchSpy.calls.allArgs().map((args) => args[0]);
    expect(urls[0]).toContain('/authors/A5047882416?select=works_count,cited_by_count,summary_stats,counts_by_year');
    expect(urls[1]).toContain('/works?filter=author.id:A5047882416&');
    expect(urls[1]).toContain('sort=cited_by_count:desc');
    expect(fetchSpy.calls.first().args[1]).toEqual({ credentials: 'omit' });
    // Menos de una página: no pide más
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  }));

  it('should emit null without citations, on errors, without an author id or on the server', fakeAsync(() => {
    fetchSpy.and.returnValue(response({ ...author, cited_by_count: 0 }));
    expect(run(createService(), 'A1')).toBeNull();

    TestBed.resetTestingModule();
    fetchSpy.and.returnValue(response({}, false));
    expect(run(createService(), 'A1')).toBeNull();

    TestBed.resetTestingModule();
    expect(run(createService(), 'W123')).toBeNull();
    TestBed.resetTestingModule();
    fetchSpy.calls.reset();
    expect(run(createService('server'), 'A1')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  }));
});
