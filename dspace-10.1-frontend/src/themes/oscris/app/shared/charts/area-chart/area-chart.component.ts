import {
  Component,
  computed,
  input,
  signal,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

import { AreaChartModel } from '../chart-geometry';
import {
  ChartLegendItem,
  OscrisChartLegendComponent,
} from '../legend/chart-legend.component';

/** Área con la evolución de un valor por año, con tooltip y tabla oculta para lectores de pantalla */
@Component({
  selector: 'ds-oscris-area-chart',
  templateUrl: './area-chart.component.html',
  styleUrls: ['../chart-svg.scss'],
  imports: [
    OscrisChartLegendComponent,
    TranslateModule,
  ],
})
export class OscrisAreaChartComponent {
  /** Clave i18n del nombre de la serie para la leyenda (sin ella no se muestra leyenda) */
  readonly legend = input<string>();
  protected readonly legendItems = computed<ChartLegendItem[]>(() => this.legend() ? [{ labelKey: this.legend(), color: 'var(--oscris-color-groups)' }] : []);
  readonly model = input.required<AreaChartModel>();
  readonly description = input.required<string>();
  /** Clave i18n del nombre de la magnitud ("Documentos") para el tooltip */
  readonly valueKey = input.required<string>();
  /** Identificador único del degradado (puede haber varios gráficos en la página) */
  readonly gradientId = input('oscris-area-gradient');

  readonly hovered = signal<number | null>(null);

  percent(value: number, total: number): number {
    return (value / total) * 100;
  }
}
