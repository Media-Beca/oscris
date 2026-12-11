import { AsyncPipe } from '@angular/common';
import { Component } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

import { ProfilePageSecurityFormComponent } from '../../../../../app/profile-page/profile-page-security-form/profile-page-security-form.component';
import { CreateProfileComponent as BaseComponent } from '../../../../../app/register-page/create-profile/create-profile.component';
import { BtnDisabledDirective } from '../../../../../app/shared/btn-disabled.directive';

/**
 * Paso 2 del registro (datos y contraseña) con el diseño de OSCRIS. Misma lógica que el de DSpace; los estilos están en
 * styles/_global-styles.scss (.oscris-auth), compartidos con el paso 1 (register-email-form).
 */
@Component({
  selector: 'ds-themed-create-profile',
  styleUrls: ['../../../../../app/register-page/create-profile/create-profile.component.scss'],
  templateUrl: './create-profile.component.html',
  imports: [
    AsyncPipe,
    BtnDisabledDirective,
    ProfilePageSecurityFormComponent,
    ReactiveFormsModule,
    RouterLink,
    TranslateModule,
  ],
})
export class CreateProfileComponent extends BaseComponent {
}
