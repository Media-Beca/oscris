import {
  AsyncPipe,
  isPlatformBrowser,
} from '@angular/common';
import {
  afterNextRender,
  Component,
  effect,
  inject,
  Injector,
  Input,
  OnInit,
  PLATFORM_ID,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ALTMETRIC_OREJIME_KEY,
  DIMENSIONS_OREJIME_KEY,
  PLUMX_OREJIME_KEY,
} from '@dspace/core/cookies/orejime-configuration';
import { Item } from '@dspace/core/shared/item.model';
import { getFirstCompletedRemoteData } from '@dspace/core/shared/operators';
import { UsageReportDataService } from '@dspace/core/statistics/usage-report-data.service';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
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
import { OscrisBadgeWidgetsService } from '../external-widgets/oscris-badge-widgets.service';
import { OscrisConsentService } from '../external-widgets/oscris-consent.service';
import { citationData } from './citation-formats';
import { OscrisCiteModalComponent } from './cite-modal.component';
import {
  OscrisOpenAccessService,
  storedCitations,
} from './open-access.service';

/**
 * Fila pequeña de datos bajo cada documento de una lista: vistas, acceso abierto o cerrado, distintivos de Dimensions,
 * Altmetric y PlumX (solo con consentimiento y si tienen datos) y "Cómo citar".
 */
@Component({
  selector: 'ds-oscris-document-metrics',
  templateUrl: './document-metrics.component.html',
  styleUrls: ['./document-metrics.component.scss'],
  imports: [
    AsyncPipe,
    TranslateModule,
  ],
})
export class OscrisDocumentMetricsComponent implements OnInit {

  @Input() item: Item;

  doi: string | null = null;
  citations$: Observable<number | null> = of(null);
  views$: Observable<number | null> = of(null);
  downloads$: Observable<number | null> = of(null);
  open$: Observable<boolean | null> = of(null);

  private readonly injector = inject(Injector);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly usageReports = inject(UsageReportDataService);
  private readonly openAccess = inject(OscrisOpenAccessService);
  private readonly consent = inject(OscrisConsentService);
  private readonly widgets = inject(OscrisBadgeWidgetsService);
  private readonly modal = inject(NgbModal);

  readonly altmetricConsent = toSignal(this.consent.consent$(ALTMETRIC_OREJIME_KEY), { initialValue: false });
  readonly plumxConsent = toSignal(this.consent.consent$(PLUMX_OREJIME_KEY), { initialValue: false });
  readonly dimensionsConsent = toSignal(this.consent.consent$(DIMENSIONS_OREJIME_KEY), { initialValue: false });

  constructor() {
    // Con consentimiento, y una vez pintados los contenedores, se dibujan los distintivos
    effect(() => {
      const providers = [
        this.dimensionsConsent() ? 'dimensions' as const : null,
        this.altmetricConsent() ? 'altmetric' as const : null,
        this.plumxConsent() ? 'plumx' as const : null,
      ].filter(Boolean);
      if (!this.doi || !providers.length) {
        return;
      }
      afterNextRender(() => providers.forEach((provider) => this.widgets.refresh(provider)), { injector: this.injector });
    });
  }

  ngOnInit(): void {
    this.doi = extractDoi(this.item.firstMetadataValue('dc.identifier.doi'));
    // Las citas guardadas en el ítem se ven ya en el HTML del servidor (útil para buscadores)
    const stored = storedCitations(this.item);
    this.citations$ = of(stored);
    // En el servidor (SSR) no se piden: son datos secundarios y retrasarían la página
    if (isPlatformBrowser(this.platformId)) {
      const openalexId = this.item.firstMetadataValue('dc.identifier.openalex');
      if (stored === null) {
        this.citations$ = this.openAccess.citations$(openalexId);
      }
      this.views$ = this.usage('TotalVisits');
      this.downloads$ = this.usage('TotalDownloads');
      this.open$ = this.openAccess.isOpen$(openalexId);
    }
  }

  /** Total de un informe de uso de DSpace, o null si no está disponible */
  private usage(type: 'TotalVisits' | 'TotalDownloads'): Observable<number | null> {
    return this.usageReports.findById(`${this.item.uuid}_${type}`).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => rd.hasSucceeded
        ? (rd.payload.points ?? []).reduce((total, point) => total + Number((point.values as any)?.views ?? 0), 0)
        : null),
      catchError(() => of(null)),
    );
  }

  cite(): void {
    const reference = this.modal.open(OscrisCiteModalComponent, { size: 'lg', ariaLabelledBy: 'oscris-cite-title' });
    reference.componentInstance.data = citationData(this.item);
  }
}
