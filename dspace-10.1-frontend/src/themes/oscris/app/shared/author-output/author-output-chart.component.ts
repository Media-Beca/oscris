import { LowerCasePipe } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  TemplateRef,
  viewChild,
} from '@angular/core';
import {
  toObservable,
  toSignal,
} from '@angular/core/rxjs-interop';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';
import { switchMap } from 'rxjs';

import {
  buildSeriesAreaChart,
  ChartSize,
  MultiAreaChartModel,
} from '../charts/chart-geometry';
import {
  ChartLegendItem,
  OscrisChartLegendComponent,
} from '../charts/legend/chart-legend.component';
import {
  AuthorOutputYear,
  MAX_YEARS,
  OscrisAuthorOutputService,
} from './author-output.service';
import { OscrisOutputLinesComponent } from './output-lines.component';

/** Tamaño lógico del SVG de la tarjeta (se escala al ancho de la columna con viewBox) */
export const CHART_SIZE: ChartSize = { width: 360, height: 200, margin: { top: 12, right: 10, bottom: 28, left: 30 } };
/** Tamaño lógico del SVG de la vista ampliada */
export const EXPANDED_CHART_SIZE: ChartSize = { width: 760, height: 360, margin: { top: 16, right: 16, bottom: 32, left: 40 } };

/**
 * Tarjeta con un gráfico de líneas de las publicaciones por año de un investigador: una línea de acceso abierto y
 * otra por suscripción (datos de OpenAlex). La tarjeta muestra los últimos MAX_YEARS años; el botón de ampliar abre
 * una ventana con el gráfico grande y todo el historial. Si no hay identificador de OpenAlex, la consulta falla o no
 * hay publicaciones, no se muestra nada.
 */
@Component({
  selector: 'ds-oscris-author-output-chart',
  templateUrl: './author-output-chart.component.html',
  styleUrls: ['./author-output-chart.component.scss'],
  imports: [
    LowerCasePipe,
    OscrisChartLegendComponent,
    OscrisOutputLinesComponent,
    TranslateModule,
  ],
})
export class OscrisAuthorOutputChartComponent {

  private readonly service = inject(OscrisAuthorOutputService);
  private readonly modal = inject(NgbModal);

  /** dc.identifier.openalex de la persona */
  readonly openalexId = input<string | null>(null);

  private readonly expandedTemplate = viewChild<TemplateRef<unknown>>('expanded');

  /** undefined mientras carga; null si no hay datos que mostrar. Todo el historial del autor */
  protected readonly data = toSignal(
    toObservable(this.openalexId).pipe(switchMap((id) => this.service.byYear$(id))),
    { initialValue: undefined as AuthorOutputYear[] | null | undefined },
  );

  /** Últimos MAX_YEARS años, para la tarjeta */
  protected readonly model = computed(() => buildModel(this.data()?.slice(-MAX_YEARS), CHART_SIZE));
  /** Todo el historial, para la vista ampliada */
  protected readonly expandedModel = computed(() => buildModel(this.data(), EXPANDED_CHART_SIZE));

  /** Totales de los años que se ven en la tarjeta */
  protected readonly totals = computed(() => sumYears(this.data()?.slice(-MAX_YEARS)));
  protected readonly expandedTotals = computed(() => sumYears(this.data()));
  /** Primer y último año del historial completo */
  protected readonly range = computed(() => {
    const data = this.data() ?? [];
    return data.length ? { from: data[0].year, to: data[data.length - 1].year } : null;
  });

  protected readonly legendItems: ChartLegendItem[] = [
    { labelKey: 'oscris.person.output.open', color: 'var(--oscris-chart-open)' },
    { labelKey: 'oscris.person.output.subscription', color: 'var(--oscris-chart-subscription)' },
  ];

  /** Abre el gráfico grande en una ventana flotante */
  expand(): void {
    const template = this.expandedTemplate();
    if (template) {
      this.modal.open(template, { size: 'xl', centered: true, ariaLabelledBy: 'oscris-output-expanded-title' });
    }
  }
}

function buildModel(data: AuthorOutputYear[] | null | undefined, size: ChartSize): MultiAreaChartModel | null {
  if (!data?.length) {
    return null;
  }
  return buildSeriesAreaChart([
    { key: 'open', data: data.map((d) => ({ year: d.year, count: d.open })) },
    { key: 'subscription', data: data.map((d) => ({ year: d.year, count: d.subscription })) },
  ], size);
}

function sumYears(data: AuthorOutputYear[] | null | undefined): { open: number, subscription: number } {
  return (data ?? []).reduce(
    (sum, d) => ({ open: sum.open + d.open, subscription: sum.subscription + d.subscription }),
    { open: 0, subscription: 0 },
  );
}
