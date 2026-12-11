import {
  ComponentFixture,
  TestBed,
} from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import {
  Observable,
  of,
  Subject,
} from 'rxjs';

import { OscrisAuthorOutputChartComponent } from './author-output-chart.component';
import {
  AuthorOutputYear,
  OscrisAuthorOutputService,
} from './author-output.service';

describe('OscrisAuthorOutputChartComponent', () => {
  let fixture: ComponentFixture<OscrisAuthorOutputChartComponent>;
  let data$: Observable<AuthorOutputYear[] | null>;
  let service: jasmine.SpyObj<OscrisAuthorOutputService>;

  const years: AuthorOutputYear[] = [
    { year: 2023, open: 1, subscription: 0 },
    { year: 2024, open: 3, subscription: 1 },
    { year: 2025, open: 3, subscription: 0 },
    { year: 2026, open: 2, subscription: 2 },
  ];

  const render = (id: string | null = 'A1') => {
    fixture = TestBed.createComponent(OscrisAuthorOutputChartComponent);
    fixture.componentRef.setInput('openalexId', id);
    fixture.detectChanges();
  };
  const all = (selector: string): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll(selector));
  const element = (selector: string): HTMLElement => fixture.nativeElement.querySelector(selector);

  beforeEach(async () => {
    data$ = of(years);
    service = jasmine.createSpyObj('OscrisAuthorOutputService', { byYear$: undefined });
    service.byYear$.and.callFake(() => data$);
    await TestBed.configureTestingModule({
      imports: [OscrisAuthorOutputChartComponent, TranslateModule.forRoot()],
      providers: [{ provide: OscrisAuthorOutputService, useValue: service }],
    }).compileComponents();
  });

  it('should draw one line per access type and a point per year', () => {
    render();

    expect(service.byYear$).toHaveBeenCalledWith('A1');
    expect(all('path.series-line.open').length).toBe(1);
    expect(all('path.series-line.subscription').length).toBe(1);
    expect(all('circle.series-point.open').length).toBe(4);
    expect(all('circle.series-point.subscription').length).toBe(4);
    expect(element('path.series-line.open').getAttribute('d')).toMatch(/^M/);
  });

  it('should show the totals of each access type', () => {
    render();

    expect(element('.total-open').textContent.trim()).toBe('9');
    expect(element('.total-subscription').textContent.trim()).toBe('3');
  });

  it('should keep the values in a table for screen readers', () => {
    render();

    const rows = all('table tbody tr').map((row) => Array.from(row.children).map((cell) => cell.textContent.trim()).join(' '));
    expect(rows).toEqual(['2023 1 0', '2024 3 1', '2025 3 0', '2026 2 2']);
  });

  it('should show both values of the hovered year in the tooltip', () => {
    render();

    all('rect.hover-band')[1].dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();

    const tooltip = element('.oscris-chart-tooltip').textContent.replace(/\s+/g, ' ');
    expect(tooltip).toContain('2024');
    expect(tooltip).toContain(': 3');
    expect(tooltip).toContain(': 1');
  });

  it('should show a placeholder while loading', () => {
    data$ = new Subject<AuthorOutputYear[] | null>();
    render();

    expect(element('.oscris-output-card.is-loading')).toBeTruthy();
    expect(element('svg')).toBeNull();
  });

  it('should show only the last 12 years in the card', () => {
    data$ = of(Array.from({ length: 20 }, (_, i) => ({ year: 2007 + i, open: 1, subscription: 0 })));
    render();

    const rows = all('table tbody tr');
    expect(rows.length).toBe(12);
    expect(rows[0].children[0].textContent.trim()).toBe('2015');
    expect(element('.total-open').textContent.trim()).toBe('12');
  });

  it('should open the whole history in a larger chart', () => {
    data$ = of(Array.from({ length: 20 }, (_, i) => ({ year: 2007 + i, open: 1, subscription: i % 2 })));
    render();

    element('.oscris-output-expand').click();
    fixture.detectChanges();

    const dialog = document.querySelector('ngb-modal-window') as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.querySelectorAll('table tbody tr').length).toBe(20);
    expect(dialog.querySelector('svg').getAttribute('viewBox')).toBe('0 0 760 360');
    expect(dialog.querySelector('.modal-header').textContent).toContain('2007–2026');

    (dialog.querySelector('.btn-close') as HTMLElement).click();
    fixture.detectChanges();
  });

  it('should show nothing without publications or when OpenAlex fails', () => {
    data$ = of([]);
    render();
    expect(element('.oscris-output-card')).toBeNull();

    data$ = of(null);
    render();
    expect(element('.oscris-output-card')).toBeNull();
  });
});
