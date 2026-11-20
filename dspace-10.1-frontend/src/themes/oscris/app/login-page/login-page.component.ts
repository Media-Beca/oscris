import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

import { LoginPageComponent as BaseComponent } from '../../../../app/login-page/login-page.component';
import { ThemedLogInComponent } from '../../../../app/shared/log-in/themed-log-in.component';

/**
 * Página de inicio de sesión de OSCRIS: tarjeta centrada con la marca y el formulario de DSpace.
 * Los métodos de acceso (contraseña, y SSO u ORCID si el backend los habilita) siguen siendo los de DSpace.
 */
@Component({
  selector: 'ds-themed-login-page',
  styleUrls: ['./login-page.component.scss'],
  templateUrl: './login-page.component.html',
  imports: [
    RouterLink,
    ThemedLogInComponent,
    TranslateModule,
  ],
})
export class LoginPageComponent extends BaseComponent {
}
