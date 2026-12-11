import {
  ComponentFixture,
  TestBed,
} from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import {
  Observable,
  of,
} from 'rxjs';

import { OscrisAffiliationsCardComponent } from './affiliations-card.component';
import {
  Affiliation,
  OscrisAffiliationsService,
} from './affiliations.service';

describe('OscrisAffiliationsCardComponent', () => {
  let fixture: ComponentFixture<OscrisAffiliationsCardComponent>;
  let data$: Observable<Affiliation[] | null>;

  const orcid = (name: string, start: number, end: number | null, role: string | null = null): Affiliation =>
    ({ name, role, start, end, current: end === null, source: 'orcid' });

  const render = () => {
    fixture = TestBed.createComponent(OscrisAffiliationsCardComponent);
    fixture.componentRef.setInput('orcid', '0000-0002-3778-9039');
    fixture.componentRef.setInput('fallbackNames', ['INTEC', 'PUCMM']);
    fixture.componentRef.setInput('fallbackCount', 3);
    fixture.detectChanges();
  };
  const text = (selector: string) => Array.from(fixture.nativeElement.querySelectorAll(selector)).map((e: HTMLElement) => e.textContent.replace(/\s+/g, ' ').trim());

  beforeEach(async () => {
    data$ = of([
      orcid('INTEC', 2020, null, 'Coordinadora Académica'),
      orcid('UNICARIBE', 2017, 2020, 'Vicerrectora'),
      orcid('PUCMM', 2014, 2017),
      orcid('UNIBE', 2010, 2016),
      orcid('UASD', 2005, 2009),
    ]);
    await TestBed.configureTestingModule({
      imports: [OscrisAffiliationsCardComponent, TranslateModule.forRoot()],
      providers: [{ provide: OscrisAffiliationsService, useValue: { byPerson$: () => data$ } }],
    }).compileComponents();
  });

  it('should list institutions with their periods, the current one marked', () => {
    render();

    expect(text('.oscris-affiliation-name')).toEqual(['INTEC', 'UNICARIBE', 'PUCMM', 'UNIBE']);
    expect(text('.oscris-affiliation-period')).toEqual([
      '2020 – oscris.person.affiliations.present', '2017 – 2020', '2014 – 2017', '2010 – 2016',
    ]);
    expect(fixture.nativeElement.querySelectorAll('.oscris-affiliation.current').length).toBe(1);
    expect(text('.oscris-affiliation-role')).toEqual(['Coordinadora Académica', 'Vicerrectora']);
    expect(text('.oscris-affiliations-count')).toEqual(['5']);
    expect(text('.oscris-affiliations-source')).toEqual(['oscris.person.affiliations.source.orcid']);
  });

  it('should show the rest on demand', () => {
    render();
    (fixture.nativeElement.querySelector('.oscris-affiliations-more') as HTMLElement).click();
    fixture.detectChanges();

    expect(text('.oscris-affiliation-name').length).toBe(5);
  });

  it('should fall back to the OSCRIS names without dates', () => {
    data$ = of([]);
    render();

    expect(text('.oscris-affiliation-name')).toEqual(['INTEC', 'PUCMM']);
    expect(text('.oscris-affiliation-period')).toEqual([]);
    expect(text('.oscris-affiliations-count')).toEqual(['3']);
    expect(fixture.nativeElement.querySelector('.oscris-affiliations-source')).toBeNull();
  });
});
