import { isPlatformBrowser } from '@angular/common';
import {
  Inject,
  Injectable,
  PLATFORM_ID,
} from '@angular/core';
import { EXTERNAL_CONSENT_EVENT } from '@dspace/core/cookies/orejime-configuration';
import {
  NativeWindowRef,
  NativeWindowService,
} from '@dspace/core/services/window.service';
import {
  fromEvent,
  Observable,
  of,
} from 'rxjs';
import {
  distinctUntilChanged,
  filter,
  map,
  startWith,
} from 'rxjs/operators';

/**
 * Estado de consentimiento (Orejime) de los servicios externos que usa el tema, como los widgets de métricas.
 * Orejime avisa mediante `orejime-configuration.ts`, que publica cada cambio en `window.oscrisConsent`
 * y lanza el evento EXTERNAL_CONSENT_EVENT. En el servidor (SSR) el consentimiento es siempre falso.
 */
@Injectable({ providedIn: 'root' })
export class OscrisConsentService {

  constructor(
    @Inject(NativeWindowService) protected _window: NativeWindowRef,
    @Inject(PLATFORM_ID) protected platformId: object,
  ) {
  }

  /**
   * Emite el consentimiento actual del servicio y cada cambio posterior.
   * @param name nombre del servicio en la configuración de Orejime (p. ej. 'altmetric')
   */
  consent$(name: string): Observable<boolean> {
    if (!isPlatformBrowser(this.platformId)) {
      return of(false);
    }
    const win: any = this._window.nativeWindow;
    return fromEvent<CustomEvent>(win, EXTERNAL_CONSENT_EVENT).pipe(
      filter((event) => event.detail?.name === name),
      map((event) => !!event.detail.consent),
      startWith(!!win.oscrisConsent?.[name]),
      distinctUntilChanged(),
    );
  }
}
