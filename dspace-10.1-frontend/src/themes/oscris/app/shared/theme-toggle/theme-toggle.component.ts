import {
  Component,
  inject,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

import { OscrisThemeModeService } from './theme-mode.service';

/**
 * Botón del header para cambiar entre modo claro y oscuro con un clic. Muestra el icono del modo al que se pasa: la luna
 * en claro y el sol en oscuro.
 */
@Component({
  selector: 'ds-oscris-theme-toggle',
  templateUrl: './theme-toggle.component.html',
  styleUrls: ['./theme-toggle.component.scss'],
  imports: [
    TranslateModule,
  ],
})
export class OscrisThemeToggleComponent {
  protected readonly themeMode = inject(OscrisThemeModeService);
}
