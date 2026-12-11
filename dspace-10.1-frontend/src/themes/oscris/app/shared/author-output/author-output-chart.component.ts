import { LowerCasePipe } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  toObservable,
  toSignal,
} from '@angular/core/rxjs-interop';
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
  OscrisAuthorOutputService,
} from './author-output.service';

/** Tamaño lógico del SVG (se escala al ancho de la columna con viewBox) */
export const CHART_SIZE: ChartSize = { width: 360, height: 200, margin: { top: 12, right: 10, bottom: 28, left: 30 } };
/** Etiquetas del eje de años que caben sin solaparse en la columna lateral */
const MAX_X_LABELS = 6;

/**
 * Tarjeta con un gráfico de líneas de las publicaciones por año de un investigador: una línea de acceso abierto y
 * otra por suscripción (datos de OpenAlex). Si no hay identificador de OpenAlex, la consulta falla o no hay
 * publicaciones, no se muestra nada.
 */
@Component({
  selector: 'ds-oscris-author-output-chart',
  templateUrl: './author-output-chart.component.html',
  styleUrls: ['../charts/chart-svg.scss', './author-output-chart.component.scss'],
  imports: [
    LowerCasePipe,
    OscrisChartLegendComponent,
    TranslateModule,
  ],
})
export class OscrisAuthorOutputChartComponent {

  private readonly service = inject(OscrisAuthorOutputService);

  /** dc.identifier.openalex de la persona */
  readonly openalexId = input<string | null>(null);

  /** undefined mientras carga; null si no hay datos que mostrar */
  protected readonly data = toSignal(
    toObservable(this.openalexId).pipe(switchMap((id) => this.service.byYear$(id))),
    { initialValue: undefined as AuthorOutputYear[] | null | undefined },
  );

  protected readonly model = computed<MultiAreaChartModel | null>(() => {
    const data = this.data();
    if (!data?.length) {
      return null;
    }
    return buildSeriesAreaChart([
      { key: 'open', data: data.map((d) => ({ year: d.year, count: d.open })) },
      { key: 'subscription', data: data.map((d) => ({ year: d.year, count: d.subscription })) },
    ], CHART_SIZE);
  });

  protected readonly totals = computed(() => (this.data() ?? []).reduce(
    (sum, d) => ({ open: sum.open + d.open, subscription: sum.subscription + d.subscription }),
    { open: 0, subscription: 0 },
  ));

  /** Cada cuántos años se rotula el eje horizontal */
  protected readonly labelStep = computed(() => Math.max(1, Math.ceil((this.data()?.length ?? 0) / MAX_X_LABELS)));

  protected readonly legendItems: ChartLegendItem[] = [
    { labelKey: 'oscris.person.output.open', color: 'var(--oscris-chart-open)' },
    { labelKey: 'oscris.person.output.subscription', color: 'var(--oscris-chart-subscription)' },
  ];

  protected readonly hovered = signal<number | null>(null);

  /** Muestra la etiqueta de un año si toca por el salto, y siempre la del último */
  showLabel(index: number, count: number): boolean {
    return index === count - 1 || (count - 1 - index) % this.labelStep() === 0;
  }

  percent(value: number, total: number): number {
    return (value / total) * 100;
  }
}
