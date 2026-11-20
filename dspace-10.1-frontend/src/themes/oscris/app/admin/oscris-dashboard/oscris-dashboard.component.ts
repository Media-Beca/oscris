import {
  DecimalPipe,
  DOCUMENT,
  NgTemplateOutlet,
} from '@angular/common';
import {
  Component,
  computed,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import {
  toObservable,
  toSignal,
} from '@angular/core/rxjs-interop';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import {
  TranslateModule,
  TranslateService,
} from '@ngx-translate/core';
import { switchMap } from 'rxjs/operators';

import { BtnDisabledDirective } from '../../../../../app/shared/btn-disabled.directive';
import { HostWindowService } from '../../../../../app/shared/host-window.service';
import { OscrisAreaChartComponent } from '../../shared/charts/area-chart/area-chart.component';
import { OscrisBarChartComponent } from '../../shared/charts/bar-chart/bar-chart.component';
import { renderChartsToJpeg } from '../../shared/charts/chart-export';
import {
  AreaChartModel,
  BarChartModel,
  buildAreaChart,
  buildBarChart,
  buildColumnChart,
  ChartSize,
  ColumnChartModel,
} from '../../shared/charts/chart-geometry';
import { OscrisColumnChartComponent } from '../../shared/charts/column-chart/column-chart.component';
import {
  OscrisStatsService,
  yearFilter,
} from '../../shared/oscris-stats.service';
import {
  filterMonths,
  growthPercent,
  monthLabel,
  OscrisAdminStatsService,
  UsageCount,
} from './oscris-admin-stats.service';

export type DashboardTab = 'overview' | 'visits' | 'content';

/** Tarjeta de indicador: valor (null mientras carga o si no está disponible) y color de entidad */
interface DashboardCard {
  id: string;
  icon: string;
  /** Color de entidad (--oscris-color-<color>): documents | institutions | researchers | groups */
  color: string;
  value: number | null;
  /** Indica que el valor es un porcentaje (se muestra con signo y %) */
  percent?: boolean;
  /** Clave i18n del texto auxiliar si no es `oscris.admin.card.<id>.note` */
  noteKey?: string;
}

const COLUMN_SIZE: ChartSize = { width: 640, height: 300, margin: { top: 12, right: 12, bottom: 32, left: 40 } };
/** El gráfico de visitas ocupa todo el ancho en su pestaña: más ancho que alto para que no se estire */
const WIDE_COLUMN_SIZE: ChartSize = { width: 1280, height: 320, margin: { top: 12, right: 16, bottom: 32, left: 48 } };
const AREA_SIZE: ChartSize = { width: 640, height: 300, margin: { top: 12, right: 16, bottom: 32, left: 40 } };
const BAR_SIZE: ChartSize = { width: 640, height: 300, margin: { top: 8, right: 36, bottom: 24, left: 170 } };

// En móvil los gráficos se dibujan con un lienzo estrecho: el SVG escala todo a la anchura de la pantalla, y con un
// lienzo de 640 px el texto de los ejes quedaría en unos 6 px
const COMPACT_COLUMN_SIZE: ChartSize = { width: 340, height: 260, margin: { top: 12, right: 8, bottom: 28, left: 34 } };
const COMPACT_AREA_SIZE: ChartSize = { width: 340, height: 260, margin: { top: 12, right: 12, bottom: 28, left: 34 } };
const COMPACT_BAR_SIZE: ChartSize = { width: 340, height: 280, margin: { top: 8, right: 28, bottom: 24, left: 112 } };
const COMPACT_LABEL_LENGTH = 17;

/**
 * Panel de administración de OSCRIS (/admin/oscris): indicadores y gráficos con datos reales de DSpace.
 * Los números salen del índice de discovery (documentos, investigadores, proyectos, instituciones, temas, años)
 * y de los informes de uso del sitio (visitas por mes, países, ciudades); no hay cifras de ejemplo.
 * Las pestañas organizan la información. El periodo se acota con un atajo (últimos meses) o con fechas desde/hasta:
 * las visitas se filtran por mes (los informes de uso son mensuales) y los documentos por año de publicación.
 */
@Component({
  selector: 'ds-oscris-dashboard',
  templateUrl: './oscris-dashboard.component.html',
  styleUrls: ['./oscris-dashboard.component.scss'],
  imports: [
    BtnDisabledDirective,
    DecimalPipe,
    NgbDropdownModule,
    NgTemplateOutlet,
    OscrisAreaChartComponent,
    OscrisBarChartComponent,
    OscrisColumnChartComponent,
    TranslateModule,
  ],
})
export class OscrisDashboardComponent {

  private readonly stats = inject(OscrisStatsService);
  private readonly adminStats = inject(OscrisAdminStatsService);
  private readonly translate = inject(TranslateService);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly windowService = inject(HostWindowService);

  /** Pantalla de móvil: gráficos con lienzo estrecho, etiquetas cortas y menos marcas en el eje */
  readonly compact = toSignal(this.windowService.isXs(), { initialValue: false });

  readonly tabs: DashboardTab[] = ['overview', 'visits', 'content'];
  readonly tab = signal<DashboardTab>('overview');

  /** Meses de visitas que se muestran: 3, 6 o 0 para todos los que tenga el informe */
  readonly periods = [3, 6, 0];
  readonly period = signal<number>(6);

  /** Fechas "AAAA-MM-DD" del filtro desde/hasta (vacías = sin límite por ese lado) */
  readonly from = signal('');
  readonly to = signal('');
  /** La fecha inicial es posterior a la final: el filtro no se aplica hasta corregirlo */
  readonly rangeInvalid = computed(() => !!this.from() && !!this.to() && this.from() > this.to());
  /** Hay un rango de fechas válido que sustituye al atajo de periodo */
  readonly hasRange = computed(() => (!!this.from() || !!this.to()) && !this.rangeInvalid());

  /**
   * Años del rango para las consultas de documentos. `filter` acota los totales y los temas (sin límite por el lado
   * vacío); `chart` es la serie anual que se dibuja (si falta el inicio, diez años antes del final; si falta el final,
   * hasta hoy).
   */
  private readonly yearBounds = computed(() => {
    if (!this.hasRange()) {
      return null;
    }
    const fromYear = this.from() ? parseInt(this.from().slice(0, 4), 10) : null;
    const toYear = this.to() ? parseInt(this.to().slice(0, 4), 10) : null;
    const chartTo = toYear ?? new Date().getFullYear();
    return {
      filter: { from: fromYear ?? 1000, to: toYear ?? 9999 },
      chart: { from: fromYear ?? chartTo - 9, to: chartTo },
    };
  });
  private readonly yearBounds$ = toObservable(this.yearBounds);

  private readonly documents = toSignal(
    this.yearBounds$.pipe(switchMap((bounds) => this.stats.count('publication', bounds ? [yearFilter(bounds.filter.from, bounds.filter.to)] : undefined))),
    { initialValue: null },
  );
  private readonly researchers = toSignal(this.stats.count('person'), { initialValue: null });
  private readonly projects = toSignal(this.stats.count('project'), { initialValue: null });
  private readonly institutions = toSignal(this.stats.count('orgunit'), { initialValue: null });
  private readonly visits = toSignal(this.adminStats.totalVisits(), { initialValue: null });
  private readonly accounts = toSignal(this.adminStats.accounts(), { initialValue: null });

  private readonly perYear = toSignal(
    this.yearBounds$.pipe(switchMap((bounds) => bounds
      ? this.stats.documentsInYears('publication', bounds.chart.from, bounds.chart.to)
      : this.stats.documentsPerYear('publication', 10))),
    { initialValue: null },
  );
  private readonly perMonth = toSignal(this.adminStats.siteUsage('TotalVisitsPerMonth'), { initialValue: null });
  private readonly countries = toSignal(this.adminStats.siteUsage('TopCountries'), { initialValue: null });
  private readonly cities = toSignal(this.adminStats.siteUsage('TopCities'), { initialValue: null });
  private readonly subjects = toSignal(
    this.yearBounds$.pipe(switchMap((bounds) => this.stats.topFacetValues('publication', 'subject', 8, bounds ? [yearFilter(bounds.filter.from, bounds.filter.to)] : undefined))),
    { initialValue: null },
  );

  /**
   * Crecimiento anual de documentos entre los dos últimos años completos (el año en curso no cuenta porque aún no ha
   * terminado). Es null si no hay base suficiente para que el porcentaje signifique algo.
   */
  readonly growth = computed(() => {
    const thisYear = new Date().getFullYear();
    return growthPercent((this.perYear() ?? []).filter((year) => year.year < thisYear).map((year) => year.count));
  });

  /** Meses de visitas dentro del rango de fechas o, sin rango, de los últimos meses del atajo (etiquetas del backend) */
  private readonly shownMonths = computed<UsageCount[] | null>(() => {
    const months = this.perMonth();
    if (months === null) {
      return null;
    }
    if (this.hasRange()) {
      return filterMonths(months, this.from(), this.to());
    }
    return this.period() > 0 ? months.slice(-this.period()) : months;
  });

  /** Visitas de los meses mostrados, con la etiqueta del mes en el idioma actual */
  readonly monthlyVisits = computed<UsageCount[] | null>(() => {
    const months = this.shownMonths();
    const lang = this.translate.getCurrentLang() || 'en';
    return months === null ? null : months.map((month) => ({ label: monthLabel(month.label, lang, !this.compact()), count: month.count }));
  });

  readonly visitsChart = computed<ColumnChartModel | null>(() => {
    const months = this.monthlyVisits();
    return months === null ? null : buildColumnChart(months, this.columnSize());
  });

  readonly documentsChart = computed<AreaChartModel | null>(() => {
    const years = this.perYear();
    if (years === null) {
      return null;
    }
    const chart = buildAreaChart(years, this.compact() ? COMPACT_AREA_SIZE : AREA_SIZE);
    // En móvil se rotula un año de cada dos para que no se pisen, contando desde el último para que siempre salga
    const last = chart.xTicks.length - 1;
    return this.compact() ? { ...chart, xTicks: chart.xTicks.filter((_, index) => (last - index) % 2 === 0) } : chart;
  });

  readonly subjectsChart = computed<BarChartModel | null>(() => {
    const subjects = this.subjects();
    return subjects === null ? null : this.barChart(subjects);
  });

  readonly countriesChart = computed<BarChartModel | null>(() => this.ranking(this.countries()));
  readonly citiesChart = computed<BarChartModel | null>(() => this.ranking(this.cities()));

  /** Tarjetas de la pestaña activa */
  readonly cards = computed<DashboardCard[]>(() => {
    const months = this.monthlyVisits() ?? [];
    switch (this.tab()) {
      case 'visits':
        return [
          { id: 'visits-total', icon: 'fa-eye', color: 'institutions', value: this.visitsTotal(), noteKey: this.hasRange() ? 'oscris.admin.card.visits-total.note-range' : undefined },
          { id: 'visits-month', icon: 'fa-calendar-day', color: 'documents', value: months.length ? months[months.length - 1].count : null },
          { id: 'visits-average', icon: 'fa-chart-simple', color: 'groups', value: months.length ? Math.round(months.reduce((sum, m) => sum + m.count, 0) / months.length) : null },
          { id: 'accounts', icon: 'fa-user-group', color: 'researchers', value: this.accounts() },
        ];
      case 'content':
        return [
          { id: 'documents', icon: 'fa-file-lines', color: 'documents', value: this.documents(), noteKey: this.hasRange() ? 'oscris.admin.card.documents.note-range' : undefined },
          { id: 'researchers', icon: 'fa-users', color: 'researchers', value: this.researchers() },
          { id: 'projects', icon: 'fa-diagram-project', color: 'institutions', value: this.projects() },
          { id: 'institutions', icon: 'fa-building-columns', color: 'groups', value: this.institutions() },
        ];
      default:
        return [
          { id: 'documents', icon: 'fa-file-lines', color: 'documents', value: this.documents(), noteKey: this.hasRange() ? 'oscris.admin.card.documents.note-range' : undefined },
          { id: 'visits-total', icon: 'fa-eye', color: 'institutions', value: this.visitsTotal(), noteKey: this.hasRange() ? 'oscris.admin.card.visits-total.note-range' : undefined },
          { id: 'accounts', icon: 'fa-user-group', color: 'groups', value: this.accounts() },
          { id: 'growth', icon: 'fa-arrow-trend-up', color: 'researchers', value: this.growth(), percent: true, noteKey: this.growth() === null && this.perYear() !== null ? 'oscris.admin.card.growth.note-empty' : undefined },
        ];
    }
  });

  /** Hay algún gráfico con datos en la pestaña activa que se pueda guardar como imagen */
  readonly hasCharts = computed(() => {
    const charts = {
      overview: [this.visitsChart(), this.documentsChart()],
      visits: [this.visitsChart(), this.countriesChart(), this.citiesChart()],
      content: [this.subjectsChart(), this.documentsChart()],
    }[this.tab()];
    return charts.some((chart) => !!chart && !chart.empty);
  });

  /** Visitas totales: con rango de fechas, la suma de los meses del rango; sin él, el total del sitio */
  private visitsTotal(): number | null {
    if (!this.hasRange()) {
      return this.visits();
    }
    const months = this.shownMonths();
    return months === null ? null : months.reduce((sum, month) => sum + month.count, 0);
  }

  /** Ranking en barras de un informe de uso; null mientras carga y sin barras si el informe no tiene datos */
  private ranking(points: UsageCount[] | null): BarChartModel | null {
    if (points === null) {
      return null;
    }
    const top = [...points].sort((a, b) => b.count - a.count).slice(0, 8);
    return this.barChart(top);
  }

  private columnSize(): ChartSize {
    if (this.compact()) {
      return COMPACT_COLUMN_SIZE;
    }
    return this.tab() === 'visits' ? WIDE_COLUMN_SIZE : COLUMN_SIZE;
  }

  private barChart(data: { label: string, count: number }[]): BarChartModel {
    return this.compact()
      ? buildBarChart(data, COMPACT_BAR_SIZE, COMPACT_LABEL_LENGTH)
      : buildBarChart(data, BAR_SIZE);
  }

  /** Elegir un atajo de periodo quita el rango de fechas */
  setPeriod(value: string): void {
    this.from.set('');
    this.to.set('');
    this.period.set(parseInt(value, 10));
  }

  clearRange(): void {
    this.from.set('');
    this.to.set('');
  }

  /** Descarga en CSV la tabla de datos del panel: cifras principales, visitas por mes, documentos por año, temas, países y ciudades */
  exportCsv(): void {
    const rows: (string | number)[][] = [['section', 'label', 'value']];
    const summary: [string, number | null][] = [
      ['oscris.admin.card.documents.title', this.documents()],
      ['oscris.admin.card.researchers.title', this.researchers()],
      ['oscris.admin.card.projects.title', this.projects()],
      ['oscris.admin.card.institutions.title', this.institutions()],
      ['oscris.admin.card.visits-total.title', this.visits()],
      ['oscris.admin.card.accounts.title', this.accounts()],
    ];
    summary.forEach(([key, value]) => value !== null && rows.push(['summary', this.translate.instant(key), value]));
    if (this.hasRange()) {
      rows.push(['filter', 'from', this.from()], ['filter', 'to', this.to()]);
    }
    (this.shownMonths() ?? []).forEach((month) => rows.push(['visits-per-month', month.label, month.count]));
    (this.perYear() ?? []).forEach((year) => rows.push(['documents-per-year', year.year, year.count]));
    (this.subjects() ?? []).forEach((subject) => rows.push(['documents-per-subject', subject.label, subject.count]));
    (this.countries() ?? []).forEach((country) => rows.push(['visits-per-country', country.label, country.count]));
    (this.cities() ?? []).forEach((city) => rows.push(['visits-per-city', city.label, city.count]));

    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    this.download(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), 'oscris-data', 'csv');
  }

  /** Guarda en una imagen JPG los gráficos de la pestaña activa, con el aspecto del tema actual */
  async exportImage(): Promise<void> {
    const host = this.host.nativeElement;
    const panels = Array.from(host.querySelectorAll<HTMLElement>('.oscris-dashboard-panel'))
      .map((panel) => ({
        title: panel.querySelector('h2')?.textContent?.trim() ?? '',
        svg: panel.querySelector<SVGSVGElement>('svg.oscris-chart-svg'),
        legend: Array.from(panel.querySelectorAll('.oscris-chart-legend-item')).map((item) => ({
          label: item.textContent?.trim() ?? '',
          color: getComputedStyle(item.querySelector('.oscris-chart-legend-swatch')).backgroundColor,
        })),
      }))
      .filter((panel) => !!panel.svg);
    if (panels.length === 0) {
      return;
    }

    const surface = getComputedStyle(host.querySelector('.oscris-dashboard-panel'));
    const tab = this.translate.instant(`oscris.admin.tab.${this.tab()}`);
    const blob = await renderChartsToJpeg(panels, {
      header: `${this.translate.instant('oscris.admin.title')} · ${tab}${this.hasRange() ? ` · ${this.from() || '…'} → ${this.to() || '…'}` : ''}`,
      background: surface.backgroundColor,
      color: getComputedStyle(host).color,
    });
    this.download(blob, `oscris-charts-${this.tab()}`, 'jpg');
  }

  private download(blob: Blob, name: string, extension: string): void {
    const url = URL.createObjectURL(blob);
    const link = this.document.createElement('a');
    link.href = url;
    link.download = `${name}-${new Date().toISOString().slice(0, 10)}.${extension}`;
    link.click();
    URL.revokeObjectURL(url);
  }
}
