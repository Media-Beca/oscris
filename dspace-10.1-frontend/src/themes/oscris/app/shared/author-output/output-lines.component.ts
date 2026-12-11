import {
  Component,
  computed,
  input,
  signal,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

import { MultiAreaChartModel } from '../charts/chart-geometry';

/**
 * Dibujo del gráfico de publicaciones por año: dos líneas (acceso abierto y por suscripción) con puntos, tooltip con
 * los dos valores del año y tabla oculta para lectores de pantalla. Lo usan la tarjeta de la ficha y su vista ampliada.
 * Las series deben venir en orden [acceso abierto, por suscripción].
 */
@Component({
  selector: 'ds-oscris-output-lines',
  templateUrl: './output-lines.component.html',
  styleUrls: ['../charts/chart-svg.scss', './output-lines.component.scss'],
  imports: [
    TranslateModule,
  ],
})
export class OscrisOutputLinesComponent {
  readonly model = input.required<MultiAreaChartModel>();
  /** Número máximo de años rotulados en el eje horizontal */
  readonly maxLabels = input(6);

  protected readonly open = computed(() => this.model().series[0]);
  protected readonly subscription = computed(() => this.model().series[1]);
  /** Cada cuántos años se rotula el eje horizontal */
  protected readonly labelStep = computed(() => Math.max(1, Math.ceil(this.model().xTicks.length / this.maxLabels())));

  protected readonly hovered = signal<number | null>(null);

  /** Muestra la etiqueta de un año si toca por el salto, y siempre la del último */
  showLabel(index: number, count: number): boolean {
    return index === count - 1 || (count - 1 - index) % this.labelStep() === 0;
  }

  percent(value: number, total: number): number {
    return (value / total) * 100;
  }
}
