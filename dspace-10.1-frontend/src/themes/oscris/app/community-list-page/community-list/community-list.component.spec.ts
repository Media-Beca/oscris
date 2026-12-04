import {
  ComponentFixture,
  TestBed,
} from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DSONameService } from '@dspace/core/breadcrumbs/dso-name.service';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { RegionLinksService } from '../../shared/region-map/region-links.service';
import { CommunityListComponent } from './community-list.component';

describe('CommunityListComponent (oscris)', () => {
  let fixture: ComponentFixture<CommunityListComponent>;

  beforeEach(async () => {
    const community = (title: string, uuid: string) => ({ uuid, firstMetadataValue: () => title });
    await TestBed.configureTestingModule({
      imports: [CommunityListComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: DSONameService, useValue: { getName: (dso: any) => dso.firstMetadataValue() } },
        {
          provide: RegionLinksService,
          useValue: {
            counts$: of([{ iso2: 'DO', uuid: 'do-uuid', count: 10 }, { iso2: 'CU', uuid: 'cu-uuid', count: 0 }]),
            topCommunities$: of([community('Dominican Republic', 'do-uuid'), community('Special projects', 'other-uuid')]),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CommunityListComponent);
    fixture.detectChanges();
  });

  it('should show a tile with its flag for each of the 13 countries', () => {
    const flags = Array.from<HTMLImageElement>(fixture.nativeElement.querySelectorAll('.oscris-country-tile img'));

    expect(flags.length).toBe(13);
    expect(flags.map((flag) => flag.getAttribute('src'))).toContain('assets/oscris/images/flags/do.svg');
  });

  it('should only link the countries that have documents', () => {
    const links = fixture.nativeElement.querySelectorAll('a.oscris-country-tile');

    expect(links.length).toBe(1);
    expect(links[0].getAttribute('href')).toBe('/communities/do-uuid');
    expect(fixture.nativeElement.querySelectorAll('.oscris-country-tile.empty').length).toBe(12);
  });

  it('should keep other top communities reachable', () => {
    expect(fixture.nativeElement.textContent).toContain('Special projects');
  });
});
