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

  it('should show six cards', () => {
    const element: HTMLElement = create().nativeElement;

    expect(element.querySelectorAll('.oscris-browse-card').length).toBe(6);
  });

  it('should open the documents sorted by date and by title', () => {
    const links = Array.from<HTMLAnchorElement>(create().nativeElement.querySelectorAll('.oscris-browse-card'))
      .map((link) => link.getAttribute('href'));

    expect(links[2]).toBe('/communities/bb/search?configuration=publication&spc.sf=dc.date.issued&spc.sd=DESC');
    expect(links[4]).toBe('/communities/bb/search?configuration=publication&spc.sf=dc.title&spc.sd=ASC');
    expect(links[3]).toBe('/communities/bb/browse/author');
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
