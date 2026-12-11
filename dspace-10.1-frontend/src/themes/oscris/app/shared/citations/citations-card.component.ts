import { DecimalPipe } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import {
  toObservable,
  toSignal,
} from '@angular/core/rxjs-interop';
import { TranslateModule } from '@ngx-translate/core';
import { switchMap } from 'rxjs';

import {
  buildColumnChart,
  ChartSize,
  ColumnChartModel,
} from '../charts/chart-geometry';
import { OscrisColumnChartComponent } from '../charts/column-chart/column-chart.component';
import {
  CitationMetrics,
  OscrisCitationsService,
} from './citations.service';

const CHART_SIZE: ChartSize = { width: 360, height: 170, margin: { top: 10, right: 6, bottom: 26, left: 32 } };

/**
 * Recuadro "Citado por" de la ficha de investigador: citas, índice h e índice i10 en total y en los últimos 5 años, y
 * citas recibidas por año, con datos de OpenAlex (misma definición que Google Scholar). Si el perfil tiene su
 * identificador de Google Scholar, enlaza su perfil allí. Sin datos de OpenAlex no se muestra.
 */
@Component({
  selector: 'ds-oscris-citations-card',
  templateUrl: './citations-card.component.html',
  styleUrls: ['./citations-card.component.scss'],
  imports: [
    DecimalPipe,
    OscrisColumnChartComponent,
    TranslateModule,
  ],
})
export class OscrisCitationsCardComponent {

  private readonly service = inject(OscrisCitationsService);

  /** dc.identifier.openalex de la persona */
  readonly openalexId = input<string | null>(null);
  /** Perfil de Google Scholar (solo si el perfil tiene su identificador) */
  readonly scholarUrl = input<string | null>(null);

  /** undefined mientras carga; null si no hay datos */
  protected readonly metrics = toSignal(
    toObservable(this.openalexId).pipe(switchMap((id) => this.service.metrics$(id))),
    { initialValue: undefined as CitationMetrics | null | undefined },
  );

  protected readonly chart = computed<ColumnChartModel | null>(() => {
    const metrics = this.metrics();
    return metrics ? buildColumnChart(metrics.byYear.map((d) => ({ label: String(d.year), count: d.count })), CHART_SIZE) : null;
  });

  /** Filas de la tabla: clave i18n y valores total / recientes */
  protected readonly rows = computed(() => {
    const m = this.metrics();
    return m ? [
      { key: 'oscris.citations.citations', total: m.citations.total, recent: m.citations.recent },
      { key: 'oscris.citations.h-index', total: m.hIndex.total, recent: m.hIndex.recent },
      { key: 'oscris.citations.i10-index', total: m.i10Index.total, recent: m.i10Index.recent },
    ] : [];
  });

  /** Si el autor tiene más obras de las consultadas, los valores recientes son una aproximación */
  protected readonly approximate = computed(() => {
    const m = this.metrics();
    return !!m && m.worksConsidered < m.worksTotal;
  });
}
