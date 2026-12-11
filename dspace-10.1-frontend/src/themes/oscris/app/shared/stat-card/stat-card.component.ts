import {
  Component,
  Input,
} from '@angular/core';

import { OscrisCountUpComponent } from '../count-up/count-up.component';

/**
 * Tarjeta de métrica de las fichas de investigador e institución (etiqueta en mayúsculas y valor grande).
 * La variante `dark` es la tarjeta destacada del diseño, con fondo oscuro punteado.
 */
@Component({
  selector: 'ds-oscris-stat-card',
  templateUrl: './stat-card.component.html',
  styleUrls: ['./stat-card.component.scss'],
  imports: [
    OscrisCountUpComponent,
  ],
})
export class OscrisStatCardComponent {

  @Input() label: string;

  /** Valor mostrado; null o undefined se muestran como un guion */
  @Input() value: string | number | null | undefined;

  /** Clase FontAwesome del icono (p. ej. "fa-users"); en la variante dark se dibuja grande y translúcido */
  @Input() icon?: string;

  @Input() dark = false;

  /** Color de entidad del icono (documents | institutions | researchers | groups), el mismo que en las tarjetas KPI de la portada */
  @Input() color?: 'documents' | 'institutions' | 'researchers' | 'groups';

  get colorVar(): string | null {
    return this.color ? `var(--oscris-color-${this.color})` : null;
  }

  /** Texto pequeño bajo el valor cuando la tarjeta es un enlace ("Ver investigadores") */
  @Input() hint?: string;

  /** En el modo claro, alinea el valor a texto en lugar de número grande (p. ej. una ubicación) */
  @Input() text = false;

  /** Los números cuentan desde 0 al cargar; el texto (p. ej. una ubicación) y la ausencia de valor se muestran tal cual */
  get count(): number | null {
    return typeof this.value === 'number' ? this.value : null;
  }
}
