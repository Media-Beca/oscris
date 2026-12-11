import { AsyncPipe } from '@angular/common';
import { Component } from '@angular/core';
import {
  FormsModule,
  ReactiveFormsModule,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { AlertComponent } from 'src/app/shared/alert/alert.component';
import { GoogleRecaptchaComponent } from 'src/app/shared/google-recaptcha/google-recaptcha.component';

import { RegisterEmailFormComponent as BaseComponent } from '../../../../app/register-email-form/register-email-form.component';
import { BtnDisabledDirective } from '../../../../app/shared/btn-disabled.directive';

/**
 * Formulario de registro (paso 1: correo) y de "¿Olvidaste tu contraseña?" con el diseño de OSCRIS: tarjeta en dos
 * paneles (marca y ventajas / formulario). Misma lógica que el de DSpace; los estilos están en styles/_global-styles.scss
 * (.oscris-auth), compartidos con el paso 2 (create-profile).
 */
@Component({
  selector: 'ds-themed-register-email-form',
  templateUrl: './register-email-form.component.html',
  imports: [
    RouterLink,
    AlertComponent,
    AsyncPipe,
    BtnDisabledDirective,
    FormsModule,
    GoogleRecaptchaComponent,
    ReactiveFormsModule,
    TranslateModule,
  ],
})
export class RegisterEmailFormComponent extends BaseComponent {
}
