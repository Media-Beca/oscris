import { TestBed } from '@angular/core/testing';
import {
  provideRouter,
  Router,
} from '@angular/router';
import { BrowseService } from '@dspace/core/browse/browse.service';
import { CollectionDataService } from '@dspace/core/data/collection-data.service';
import { createSuccessfulRemoteDataObject$ } from '@dspace/core/utilities/remote-data.utils';
import { TranslateModule } from '@ngx-translate/core';

import { SearchService } from '../../../../../app/shared/search/search.service';
import { OscrisCommunityBrowseComponent } from './community-browse.component';

describe('OscrisCommunityBrowseComponent', () => {
  const total = (count: number) => createSuccessfulRemoteDataObject$({ totalElements: count } as any);

  const create = () => {
    const fixture = TestBed.createComponent(OscrisCommunityBrowseComponent);
    fixture.componentRef.setInput('id', 'bb');
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OscrisCommunityBrowseComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: SearchService, useValue: { search: () => total(100) } },
        { provide: BrowseService, useValue: { getBrowseEntriesFor: () => total(40) } },
        { provide: CollectionDataService, useValue: { findByParent: () => total(3) } },
      ],
    }).compileComponents();
  });

  it('should show documents, profiles, theses and institutions', () => {
    const element: HTMLElement = create().nativeElement;

    expect(element.querySelectorAll('.oscris-browse-card').length).toBe(4);
  });

  it('should link each card to its search configuration', () => {
    const links = Array.from<HTMLAnchorElement>(create().nativeElement.querySelectorAll('.oscris-browse-card'))
      .map((link) => link.getAttribute('href'));

    expect(links).toEqual([
      '/communities/bb/search?configuration=publication',
      '/communities/bb/search?configuration=person',
      '/communities/bb/search?configuration=publication&query=dc.type:Thesis',
      '/communities/bb/search?configuration=orgunit',
    ]);
  });

  it('should mark the institutions card as current when browsing institutions', () => {
    const router = TestBed.inject(Router);
    spyOnProperty(router, 'url').and.returnValue('/communities/bb/search?configuration=orgunit');

    const current = create().nativeElement.querySelector('.oscris-browse-card.current');

    expect(current.getAttribute('href')).toBe('/communities/bb/search?configuration=orgunit');
  });

  it('should go to the documents when entering the community', () => {
    const router = TestBed.inject(Router);
    spyOnProperty(router, 'url').and.returnValue('/communities/bb');
    const navigate = spyOn(router, 'navigate').and.resolveTo(true);
    create();

    expect(navigate).toHaveBeenCalledWith(['/communities/bb/search'],
      { queryParams: { configuration: 'publication' }, replaceUrl: true });
  });
});
