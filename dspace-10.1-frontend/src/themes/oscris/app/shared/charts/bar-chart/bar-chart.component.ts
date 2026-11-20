import {
  Component,
  computed,
  input,
} from '@angular/core';

import { BarChartModel } from '../chart-geometry';
import {
  ChartLegendItem,
  OscrisChartLegendComponent,
} from '../legend/chart-legend.component';

/** Ranking en barras horizontales (temas, países…), con tabla oculta para lectores de pantalla */
@Component({
  selector: 'ds-oscris-bar-chart',
  templateUrl: './bar-chart.component.html',
  styleUrls: ['../chart-svg.scss'],
  imports: [
    OscrisChartLegendComponent,
  ],
})
export class OscrisBarChartComponent {
  /** Clave i18n del nombre de la serie para la leyenda (sin ella no se muestra leyenda) */
  readonly legend = input<string>();
  protected readonly legendItems = computed<ChartLegendItem[]>(() => this.legend() ? [{ labelKey: this.legend(), color: 'var(--oscris-color-institutions)' }] : []);
  readonly model = input.required<BarChartModel>();
  readonly description = input.required<string>();
}
