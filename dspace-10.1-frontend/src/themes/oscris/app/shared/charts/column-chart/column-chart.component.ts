import {
  Component,
  computed,
  input,
  signal,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

import { ColumnChartModel } from '../chart-geometry';
import {
  ChartLegendItem,
  OscrisChartLegendComponent,
} from '../legend/chart-legend.component';

/**
 * Columnas verticales (valores por periodo). El SVG se dibuja con la geometría calculada por D3
 * y lleva una tabla oculta con los mismos datos para lectores de pantalla.
 */
@Component({
  selector: 'ds-oscris-column-chart',
  templateUrl: './column-chart.component.html',
  styleUrls: ['../chart-svg.scss'],
  imports: [
    OscrisChartLegendComponent,
    TranslateModule,
  ],
})
export class OscrisColumnChartComponent {
  /** Clave i18n del nombre de la serie para la leyenda (sin ella no se muestra leyenda) */
  readonly legend = input<string>();
  protected readonly legendItems = computed<ChartLegendItem[]>(() => this.legend() ? [{ labelKey: this.legend(), color: 'var(--oscris-color-institutions)' }] : []);
  readonly model = input.required<ColumnChartModel>();
  /** Descripción del gráfico para lectores de pantalla */
  readonly description = input.required<string>();
  /** Clave i18n del nombre de la magnitud ("Visitas") para el tooltip */
  readonly valueKey = input.required<string>();

  /** Índice de la columna bajo el cursor */
  readonly hovered = signal<number | null>(null);

  percent(value: number, total: number): number {
    return (value / total) * 100;
  }
}
