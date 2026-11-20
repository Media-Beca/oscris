import {
  Component,
  input,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

export interface ChartLegendItem {
  /** Clave i18n del nombre de la serie */
  labelKey: string;
  /** Color de la serie (cualquier valor CSS, normalmente una variable `--oscris-color-*`) */
  color: string;
}

/** Leyenda de un gráfico: un punto de color y el nombre de cada serie */
@Component({
  selector: 'ds-oscris-chart-legend',
  templateUrl: './chart-legend.component.html',
  styleUrls: ['./chart-legend.component.scss'],
  imports: [
    TranslateModule,
  ],
})
export class OscrisChartLegendComponent {
  readonly items = input.required<ChartLegendItem[]>();
}
