import {
  Component,
  inject,
  input,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '@dspace/core/auth/auth.service';
import {
  NgbDropdown,
  NgbDropdownItem,
  NgbDropdownMenu,
  NgbDropdownToggle,
  NgbModal,
  NgbModalRef,
} from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';
import {
  firstValueFrom,
  of,
  take,
} from 'rxjs';

import { getRegisterRoute } from '../../../../../app/app-routing-paths';
import {
  emailDomain,
  isInstitutionalEmail,
} from './free-email-domains';
import {
  CvFormat,
  CvPersonInput,
  OscrisResearcherCvService,
} from './researcher-cv.service';

/**
 * Botón "Descargar CV" (OSCRIS OCV) de la ficha de investigador, con dos formatos: PDF y OCV en JSON-LD.
 * Solo descarga para usuarios con sesión iniciada cuya cuenta tenga
 * correo institucional (cualquier dominio que no sea de un proveedor gratuito o desechable). Las cuentas de DSpace
 * se crean confirmando el correo con un enlace, así que el correo de la sesión ya está verificado.
 * Sin sesión, ofrece iniciarla o registrarse y vuelve a esta ficha; con correo gratuito, explica el motivo.
 * El CV se compone con datos públicos de la ficha: este control es la condición de uso de la plataforma, no protege
 * información privada.
 */
@Component({
  selector: 'ds-oscris-cv-download-button',
  templateUrl: './cv-download-button.component.html',
  styleUrls: ['./cv-download-button.component.scss'],
  imports: [
    NgbDropdown,
    NgbDropdownItem,
    NgbDropdownMenu,
    NgbDropdownToggle,
    TranslateModule,
  ],
})
export class OscrisCvDownloadButtonComponent {

  private readonly auth = inject(AuthService);
  private readonly modal = inject(NgbModal);
  private readonly router = inject(Router);
  private readonly cv = inject(OscrisResearcherCvService);

  readonly person = input.required<CvPersonInput>();

  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  /** Dominio del correo de la sesión, para explicar por qué no se permite */
  protected readonly blockedDomain = signal<string | null>(null);

  private readonly loginTemplate = viewChild.required<TemplateRef<unknown>>('loginRequired');
  private readonly institutionalTemplate = viewChild.required<TemplateRef<unknown>>('institutionalRequired');
  private openModal: NgbModalRef | null = null;

  async onClick(format: CvFormat = 'pdf'): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.failed.set(false);
    const authenticated = await firstValueFrom(this.auth.isAuthenticated().pipe(take(1)));
    if (!authenticated) {
      this.open(this.loginTemplate());
      return;
    }
    const user = await firstValueFrom((this.auth.getAuthenticatedUserFromStoreIfAuthenticated() ?? of(null)).pipe(take(1)));
    if (!isInstitutionalEmail(user?.email)) {
      this.blockedDomain.set(emailDomain(user?.email));
      this.open(this.institutionalTemplate());
      return;
    }
    this.busy.set(true);
    try {
      await this.cv.download(this.person(), format);
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  /** Inicia sesión y vuelve a esta ficha */
  login(): void {
    this.auth.setRedirectUrl(this.router.url);
    this.close();
    void this.router.navigate(['/login']);
  }

  register(): void {
    this.auth.setRedirectUrl(this.router.url);
    this.close();
    void this.router.navigate([getRegisterRoute()]);
  }

  close(): void {
    this.openModal?.dismiss();
    this.openModal = null;
  }

  private open(template: TemplateRef<unknown>): void {
    this.openModal = this.modal.open(template, { centered: true, ariaLabelledBy: 'oscris-cv-modal-title' });
  }
}
