import {
  AsyncPipe,
  isPlatformBrowser,
} from '@angular/common';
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
  PLATFORM_ID,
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

import {
  OscrisOpenAccessService,
  storedCitations,
} from '../document-metrics/open-access.service';
import { extractDoi } from '../doi.util';
import { OscrisBadgeWidgetsService } from '../external-widgets/oscris-badge-widgets.service';
import { OscrisConsentService } from '../external-widgets/oscris-consent.service';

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
  citations$: Observable<number | null>;
  views$: Observable<number | null>;
  downloads$: Observable<number | null>;

  protected injector = inject(Injector);
  protected usageReports = inject(UsageReportDataService);
  protected orejime = inject(OrejimeService);
  protected widgets = inject(OscrisBadgeWidgetsService);
  protected consent = inject(OscrisConsentService);
  protected host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected destroyRef = inject(DestroyRef);
  protected openAccess = inject(OscrisOpenAccessService);
  protected platformId = inject(PLATFORM_ID);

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
          this.widgets.refresh('dimensions');
        }
        if (altmetric) {
          this.widgets.refresh('altmetric');
        }
        if (plumx) {
          this.widgets.refresh('plumx');
        }
      }, { injector: this.injector });
    });
  }

  ngOnInit(): void {
    this.doi = extractDoi(this.item.firstMetadataValue('dc.identifier.doi'));
    // Citas: las guardadas en el ítem (oscris.citations); si no las tiene, se piden a OpenAlex desde el navegador
    const stored = storedCitations(this.item);
    this.citations$ = stored !== null || !isPlatformBrowser(this.platformId)
      ? of(stored)
      : this.openAccess.citations$(this.item.firstMetadataValue('dc.identifier.openalex'));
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
