import {
  fakeAsync,
  TestBed,
  tick,
} from '@angular/core/testing';
import { NativeWindowService } from '@dspace/core/services/window.service';

import {
  BATCH_DELAY,
  OscrisOpenAccessService,
} from './open-access.service';

describe('OscrisOpenAccessService', () => {
  let service: OscrisOpenAccessService;
  let fetchSpy: jasmine.Spy;

  beforeEach(() => {
    fetchSpy = jasmine.createSpy('fetch').and.returnValue(Promise.resolve({
      ok: true,
      json: () => Promise.resolve({
        results: [
          { id: 'https://openalex.org/W1', open_access: { is_oa: true } },
          { id: 'https://openalex.org/W2', open_access: { is_oa: false } },
        ],
      }),
    }));
    TestBed.configureTestingModule({
      providers: [{ provide: NativeWindowService, useValue: { nativeWindow: { fetch: fetchSpy } } }],
    });
    service = TestBed.inject(OscrisOpenAccessService);
  });

  it('should ask for all the documents of a page in a single request', fakeAsync(() => {
    const results: Record<string, boolean | null> = {};
    service.isOpen$('https://openalex.org/W1').subscribe((value) => results.W1 = value);
    service.isOpen$('W2').subscribe((value) => results.W2 = value);
    service.isOpen$('W3').subscribe((value) => results.W3 = value);
    tick(BATCH_DELAY);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.calls.mostRecent().args[0]).toContain('filter=openalex_id:W1|W2|W3&');
    expect(results).toEqual({ W1: true, W2: false, W3: null });
  }));

  it('should remember the answer', fakeAsync(() => {
    service.isOpen$('W1').subscribe();
    tick(BATCH_DELAY);
    let value: boolean | null;
    service.isOpen$('W1').subscribe((result) => value = result);
    tick(BATCH_DELAY);

    expect(value).toBeTrue();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  }));

  it('should answer null on error and try again later', fakeAsync(() => {
    fetchSpy.and.returnValue(Promise.resolve({ ok: false, status: 429 }));
    let value: boolean | null = true;
    service.isOpen$('W1').subscribe((result) => value = result);
    tick(BATCH_DELAY);
    expect(value).toBeNull();

    service.isOpen$('W1').subscribe();
    tick(BATCH_DELAY);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  }));

  it('should not ask without an OpenAlex identifier', fakeAsync(() => {
    let value: boolean | null = true;
    service.isOpen$(undefined).subscribe((result) => value = result);
    tick(BATCH_DELAY);

    expect(value).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  }));
});
