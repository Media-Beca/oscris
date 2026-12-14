import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { APP_CONFIG } from '@dspace/config/app-config.interface';
import { Subject } from 'rxjs';

import { HreflangService } from './hreflang.service';

describe('HreflangService', () => {
  let service: HreflangService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events: new Subject() } },
        {
          provide: APP_CONFIG, useValue: {
            ui: { baseUrl: 'https://oscris.org' },
            languages: [
              { code: 'en', active: true }, { code: 'es', active: true }, { code: 'fr', active: true }, { code: 'de', active: true },
            ],
          },
        },
      ],
    });
    service = TestBed.inject(HreflangService);
  });

  it('should announce es, en, fr and x-default for an entity page', () => {
    expect(service.alternates('/entities/person/abc')).toEqual([
      { hreflang: 'es', href: 'https://oscris.org/entities/person/abc?lang=es' },
      { hreflang: 'en', href: 'https://oscris.org/entities/person/abc?lang=en' },
      { hreflang: 'fr', href: 'https://oscris.org/entities/person/abc?lang=fr' },
      { hreflang: 'x-default', href: 'https://oscris.org/entities/person/abc' },
    ]);
  });

  it('should replace an existing lang parameter and keep the others', () => {
    const result = service.alternates('/communities/x?lang=fr&cp.page=2');
    expect(result[1]).toEqual({ hreflang: 'en', href: 'https://oscris.org/communities/x?cp.page=2&lang=en' });
    expect(result[3]).toEqual({ hreflang: 'x-default', href: 'https://oscris.org/communities/x?cp.page=2' });
  });

  it('should not announce alternates for pages that are not indexed', () => {
    expect(service.alternates('/search?query=cuba')).toEqual([]);
    expect(service.alternates('/admin/oscris')).toEqual([]);
    expect(service.alternates('/login')).toEqual([]);
  });
});
