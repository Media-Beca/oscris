import {
  fakeAsync,
  TestBed,
  tick,
} from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
} from '@angular/router';
import { SearchFilter } from '@dspace/core/shared/search/models/search-filter.model';
import { createSuccessfulRemoteDataObject$ } from '@dspace/core/utilities/remote-data.utils';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { SEARCH_CONFIG_SERVICE } from '../../../../../../app/my-dspace-page/my-dspace-configuration.service';
import { SearchService } from '../../../../../../app/shared/search/search.service';
import { RegionLinksService } from '../../region-map/region-links.service';
import { OscrisCountryFilterComponent } from './country-filter.component';

describe('OscrisCountryFilterComponent', () => {
  let searchService: jasmine.SpyObj<SearchService>;
  let router: any;
  const totals: Record<string, number> = { do: 20, ht: 0, bb: 35 };
  const filters = [new SearchFilter('f.subject', ['Medicine,equals'])];

  const create = (scope: string = null, configuration = 'publication') => {
    const fixture = TestBed.createComponent(OscrisCountryFilterComponent);
    fixture.componentRef.setInput('configuration', configuration);
    fixture.componentRef.setInput('scope', scope);
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    return fixture;
  };
  /** Nombre y recuento de cada país de la lista */
  const rows = (element: HTMLElement) => Array.from(element.querySelectorAll('li'))
    .map((row) => Array.from(row.querySelectorAll('span')).map((span) => span.textContent.trim()).join(' '));

  beforeEach(async () => {
    searchService = jasmine.createSpyObj('SearchService', ['search']);
    searchService.search.and.callFake((options: any) =>
      createSuccessfulRemoteDataObject$({ totalElements: totals[options.scope] } as any));
    router = { url: '/search?configuration=publication', navigate: jasmine.createSpy('navigate') };

    await TestBed.configureTestingModule({
      imports: [OscrisCountryFilterComponent, TranslateModule.forRoot()],
      providers: [
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: {} },
        { provide: SearchService, useValue: searchService },
        { provide: SEARCH_CONFIG_SERVICE, useValue: { getCurrentQuery: () => of('zika'), getCurrentFilters: () => of(filters) } },
        {
          provide: RegionLinksService,
          useValue: { countries$: of([{ iso2: 'DO', uuid: 'do' }, { iso2: 'HT', uuid: 'ht' }, { iso2: 'BB', uuid: 'bb' }]) },
        },
      ],
    }).compileComponents();
  });

  it('should list the countries with results, the largest first', fakeAsync(() => {
    const fixture = create();

    expect(rows(fixture.nativeElement)).toEqual(['Barbados 35', 'Dominican Republic 20']);
  }));

  it('should count with the current search and filters', fakeAsync(() => {
    create();
    const options: any = searchService.search.calls.mostRecent().args[0];

    expect(options.configuration).toBe('publication');
    expect(options.query).toBe('zika');
    expect(options.filters).toEqual(filters);
  }));

  it('should use the general search when no configuration is given', fakeAsync(() => {
    const fixture = create(null, null);

    expect((searchService.search.calls.mostRecent().args[0] as any).configuration).toBe('default');
    expect(fixture.nativeElement.querySelector('.oscris-country-filter')).not.toBeNull();
  }));

  it('should search inside the community of the chosen country', fakeAsync(() => {
    const fixture = create();
    fixture.nativeElement.querySelector('input').click();

    expect(router.navigate.calls.mostRecent().args[1].queryParams).toEqual({ 'scope': 'bb', 'spc.page': 1 });
  }));

  it('should keep the chosen country visible and let it be removed', fakeAsync(() => {
    const fixture = create('ht');
    const checked: HTMLInputElement = fixture.nativeElement.querySelector('input:checked');

    expect(checked.closest('li').textContent).toContain('Haiti');
    checked.click();
    expect(router.navigate.calls.mostRecent().args[1].queryParams.scope).toBeNull();
  }));

  it('should not appear outside the search page', fakeAsync(() => {
    router.url = '/communities/do';
    const fixture = create();

    expect(fixture.nativeElement.querySelector('.oscris-country-filter')).toBeNull();
    expect(searchService.search).not.toHaveBeenCalled();
  }));
});
