import {
  ComponentFixture,
  TestBed,
} from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import {
  Observable,
  of,
} from 'rxjs';

import { OscrisCitationsCardComponent } from './citations-card.component';
import {
  CitationMetrics,
  OscrisCitationsService,
} from './citations.service';

describe('OscrisCitationsCardComponent', () => {
  let fixture: ComponentFixture<OscrisCitationsCardComponent>;
  let data$: Observable<CitationMetrics | null>;

  const metrics: CitationMetrics = {
    citations: { total: 126, recent: 108 },
    hIndex: { total: 7, recent: 6 },
    i10Index: { total: 3, recent: 2 },
    since: 2021,
    byYear: [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].map((year, i) => ({ year, count: i * 3 })),
    worksConsidered: 21,
    worksTotal: 21,
  };

  const render = (scholarUrl: string | null = null) => {
    fixture = TestBed.createComponent(OscrisCitationsCardComponent);
    fixture.componentRef.setInput('openalexId', 'A1');
    fixture.componentRef.setInput('scholarUrl', scholarUrl);
    fixture.detectChanges();
  };
  const element = (selector: string): HTMLElement => fixture.nativeElement.querySelector(selector);

  beforeEach(async () => {
    data$ = of(metrics);
    await TestBed.configureTestingModule({
      imports: [OscrisCitationsCardComponent, TranslateModule.forRoot()],
      providers: [{ provide: OscrisCitationsService, useValue: { metrics$: () => data$ } }],
    }).compileComponents();
  });

  it('should show citations, h-index and i10-index in total and since the recent year', () => {
    render();

    const rows = Array.from(fixture.nativeElement.querySelectorAll('.oscris-citations-table tbody tr')).map((tr: HTMLElement) =>
      Array.from(tr.children).map((cell) => cell.textContent.trim()));
    expect(rows).toEqual([
      ['oscris.citations.citations', '126', '108'],
      ['oscris.citations.h-index', '7', '6'],
      ['oscris.citations.i10-index', '3', '2'],
    ]);
    expect(fixture.nativeElement.querySelectorAll('rect.column').length).toBe(8);
  });

  it('should link Google Scholar only when the profile has its id', () => {
    render();
    expect(element('.oscris-citations-scholar')).toBeNull();

    render('https://scholar.google.com/citations?user=Lx3bgJgAAAAJ');
    expect(element('.oscris-citations-scholar').getAttribute('href')).toBe('https://scholar.google.com/citations?user=Lx3bgJgAAAAJ');
  });

  it('should warn when recent values are estimated from part of the works', () => {
    data$ = of({ ...metrics, worksConsidered: 1000, worksTotal: 1500 });
    render();

    expect(element('.oscris-citations-source').textContent).toContain('oscris.citations.approximate');
  });

  it('should show nothing without data', () => {
    data$ = of(null);
    render();

    expect(element('.oscris-citations')).toBeNull();
  });
});
