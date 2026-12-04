import {
  fakeAsync,
  TestBed,
  tick,
} from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
} from '@angular/router';
import { createSuccessfulRemoteDataObject$ } from '@dspace/core/utilities/remote-data.utils';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { SEARCH_CONFIG_SERVICE } from '../../../../../../app/my-dspace-page/my-dspace-configuration.service';
import { SearchService } from '../../../../../../app/shared/search/search.service';
import { OscrisTypeFilterComponent } from './type-filter.component';

describe('OscrisTypeFilterComponent', () => {
  let router: any;
  const totals: Record<string, number> = { publication: 20, person: 7, orgunit: 0 };

  const create = () => {
    const fixture = TestBed.createComponent(OscrisTypeFilterComponent);
    fixture.componentRef.setInput('configuration', 'publication');
    fixture.componentRef.setInput('scope', 'bb');
    fixture.detectChanges();
    tick(100);
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(async () => {
    const searchService = jasmine.createSpyObj('SearchService', ['search']);
    searchService.search.and.callFake((options: any) =>
      createSuccessfulRemoteDataObject$({ totalElements: totals[options.configuration] } as any));
    router = { url: '/communities/bb/search', navigate: jasmine.createSpy('navigate') };

    await TestBed.configureTestingModule({
      imports: [OscrisTypeFilterComponent, TranslateModule.forRoot()],
      providers: [
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: {} },
        { provide: SearchService, useValue: searchService },
        { provide: SEARCH_CONFIG_SERVICE, useValue: { getCurrentQuery: () => of('zika') } },
      ],
    }).compileComponents();
  });

  it('should offer the types with results, with the current one checked', fakeAsync(() => {
    const element: HTMLElement = create().nativeElement;

    expect(element.querySelectorAll('li').length).toBe(2);
    expect(element.querySelector('input:checked').closest('li').textContent).toContain('20');
  }));

  it('should switch to another type keeping only the searched text', fakeAsync(() => {
    const element: HTMLElement = create().nativeElement;
    element.querySelectorAll('input')[1].click();

    expect(router.navigate.calls.mostRecent().args[1].queryParams)
      .toEqual({ 'configuration': 'person', 'query': 'zika', 'spc.page': 1 });
  }));

  it('should not appear outside a community page', fakeAsync(() => {
    router.url = '/search?configuration=publication';

    expect(create().nativeElement.querySelector('.oscris-type-filter')).toBeNull();
  }));
});
