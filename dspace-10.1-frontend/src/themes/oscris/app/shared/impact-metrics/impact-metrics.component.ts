import { AsyncPipe } from '@angular/common';
import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  Input,
  OnInit,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { OrejimeService } from '@dspace/core/cookies/orejime.service';
import {
  ALTMETRIC_OREJIME_KEY,
  DIMENSIONS_OREJIME_KEY,
  PLUMX_OREJIME_KEY,
} from '@dspace/core/cookies/orejime-configuration';
import { Item } from '@dspace/core/shared/item.model';
import { getFirstCompletedRemoteData } from '@dspace/core/shared/operators';
import { UsageReportDataService } from '@dspace/core/statistics/usage-report-data.service';
import { TranslateModule } from '@ngx-translate/core';
import {
  Observable,
  of,
} from 'rxjs';
import {
  catchError,
  map,
} from 'rxjs/operators';

import { extractDoi } from '../doi.util';
import { OscrisConsentService } from '../external-widgets/oscris-consent.service';
import { OscrisScriptLoaderService } from '../external-widgets/oscris-script-loader.service';

/** Scripts oficiales de los widgets (ver docs.altmetric.com/badges, plu.mx/developers/widgets y badge.dimensions.ai) */
const DIMENSIONS_SCRIPT = 'https://badge.dimensions.ai/badge.js';
const ALTMETRIC_SCRIPT = 'https://embed.altmetric.com/assets/embed.js';
const PLUMX_SCRIPT = 'https://cdn.plu.mx/widget-popup.js';

/**
 * Tarjeta "Impact Metrics" de la ficha de documento:
 * - Vistas y descargas: estadísticas internas de DSpace.
 * - Dimensions, Altmetric y PlumX: widgets de terceros por DOI. Solo se cargan con el consentimiento del usuario (Orejime).
 */
@Component({
  selector: 'ds-oscris-impact-metrics',
  templateUrl: './impact-metrics.component.html',
  styleUrls: ['./impact-metrics.component.scss'],
  imports: [
    AsyncPipe,
    TranslateModule,
  ],
})
export class OscrisImpactMetricsComponent implements OnInit {

  @Input() item: Item;

  doi: string | null = null;
  views$: Observable<number | null>;
  downloads$: Observable<number | null>;

  protected injector = inject(Injector);
  protected usageReports = inject(UsageReportDataService);
  protected orejime = inject(OrejimeService);
  protected scripts = inject(OscrisScriptLoaderService);
  protected consent = inject(OscrisConsentService);
  protected host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected destroyRef = inject(DestroyRef);

  /** Algún widget de terceros tiene datos y se ve: solo entonces se dibuja la línea que lo separa de Vistas y Descargas */
  readonly widgetsVisible = signal(false);

  readonly altmetricConsent = toSignal(this.consent.consent$(ALTMETRIC_OREJIME_KEY), { initialValue: false });
  readonly plumxConsent = toSignal(this.consent.consent$(PLUMX_OREJIME_KEY), { initialValue: false });
  readonly dimensionsConsent = toSignal(this.consent.consent$(DIMENSIONS_OREJIME_KEY), { initialValue: false });

  constructor() {
    // Los widgets se insertan y se ocultan solos (sin datos): se vigila la fila para saber si queda alguno visible
    afterNextRender(() => {
      const check = () => this.widgetsVisible.set(
        Array.from(this.host.nativeElement.querySelectorAll('.oscris-metrics-widgets > *'))
          .some((widget: HTMLElement) => widget.offsetWidth > 0),
      );
      const observer = new MutationObserver(check);
      observer.observe(this.host.nativeElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
      this.destroyRef.onDestroy(() => observer.disconnect());
      check();
    });

    // Cuando cambia el consentimiento, y una vez pintados los contenedores, se cargan los scripts y se inicializan los widgets
    effect(() => {
      const altmetric = this.altmetricConsent();
      const plumx = this.plumxConsent();
      const dimensions = this.dimensionsConsent();
      if (!this.doi || (!altmetric && !plumx && !dimensions)) {
        return;
      }
      afterNextRender(() => {
        if (dimensions) {
          this.scripts.load(DIMENSIONS_SCRIPT)
            .then(() => (window as any).__dimensions_embed?.addBadges?.())
            .catch(() => undefined);
        }
        if (altmetric) {
          this.scripts.load(ALTMETRIC_SCRIPT)
            .then(() => (window as any)._altmetric_embed_init?.())
            .catch(() => undefined);
        }
        if (plumx) {
          this.scripts.load(PLUMX_SCRIPT)
            .then(() => (window as any).__plumX?.widgets?.init?.())
            .catch(() => undefined);
        }
      }, { injector: this.injector });
    });
  }

  ngOnInit(): void {
    this.doi = extractDoi(this.item.firstMetadataValue('dc.identifier.doi'));
    this.views$ = this.usage('TotalVisits');
    this.downloads$ = this.usage('TotalDownloads');
  }

  get allConsented(): boolean {
    return this.dimensionsConsent() && this.altmetricConsent() && this.plumxConsent();
  }

  openCookieSettings(): void {
    this.orejime.showSettings();
  }

  /**
   * Suma las vistas de un informe de uso, o null si no está disponible (p. ej. sin permiso).
   */
  protected usage(type: 'TotalVisits' | 'TotalDownloads'): Observable<number | null> {
    return this.usageReports.findById(`${this.item.uuid}_${type}`).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => rd.hasSucceeded
        ? (rd.payload.points ?? []).reduce((total, point) => total + Number((point.values as any)?.views ?? 0), 0)
        : null),
      catchError(() => of(null)),
    );
  }
}
