import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DSONameService } from '@dspace/core/breadcrumbs/dso-name.service';
import { BitstreamDataService } from '@dspace/core/data/bitstream-data.service';
import { NotificationsService } from '@dspace/core/notification-system/notifications.service';
import {
  NativeWindowRef,
  NativeWindowService,
} from '@dspace/core/services/window.service';
import { Bitstream } from '@dspace/core/shared/bitstream.model';
import { Context } from '@dspace/core/shared/context.model';
import { getFirstCompletedRemoteData } from '@dspace/core/shared/operators';
import { ViewMode } from '@dspace/core/shared/view-mode.model';
import {
  TranslateModule,
  TranslateService,
} from '@ngx-translate/core';
import {
  Observable,
  of,
} from 'rxjs';
import {
  defaultIfEmpty,
  map,
  switchMap,
} from 'rxjs/operators';
import { ItemPageLicenseFieldComponent } from 'src/app/item-page/simple/field-components/specific-field/license/item-page-license-field.component';
import { ThemedFileDownloadLinkComponent } from 'src/app/shared/file-download-link/themed-file-download-link.component';
import { ThemedBadgesComponent } from 'src/app/shared/object-collection/shared/badges/themed-badges.component';

import { CollectionsComponent } from '../../../../../../../app/item-page/field-components/collections/collections.component';
import { ThemedMediaViewerComponent } from '../../../../../../../app/item-page/media-viewer/themed-media-viewer.component';
import { MiradorViewerComponent } from '../../../../../../../app/item-page/mirador-viewer/mirador-viewer.component';
import { ThemedFileSectionComponent } from '../../../../../../../app/item-page/simple/field-components/file-section/themed-file-section.component';
import { ItemPageAbstractFieldComponent } from '../../../../../../../app/item-page/simple/field-components/specific-field/abstract/item-page-abstract-field.component';
import { GenericItemPageFieldComponent } from '../../../../../../../app/item-page/simple/field-components/specific-field/generic/generic-item-page-field.component';
import { GeospatialItemPageFieldComponent } from '../../../../../../../app/item-page/simple/field-components/specific-field/geospatial/geospatial-item-page-field.component';
import { ItemPageUriFieldComponent } from '../../../../../../../app/item-page/simple/field-components/specific-field/uri/item-page-uri-field.component';
import { PublicationComponent as BaseComponent } from '../../../../../../../app/item-page/simple/item-types/publication/publication.component';
import { ThemedMetadataRepresentationListComponent } from '../../../../../../../app/item-page/simple/metadata-representation-list/themed-metadata-representation-list.component';
import { RelatedItemsComponent } from '../../../../../../../app/item-page/simple/related-items/related-items-component';
import { AttachmentSectionComponent } from '../../../../../../../app/shared/bitstream-attachment/section/attachment-section.component';
import { DsoEditMenuComponent } from '../../../../../../../app/shared/dso-page/dso-edit-menu/dso-edit-menu.component';
import { listableObjectComponent } from '../../../../../../../app/shared/object-collection/shared/listable-object/listable-object.decorator';
import { ThemedResultsBackButtonComponent } from '../../../../../../../app/shared/results-back-button/themed-results-back-button.component';
import { extractDoi } from '../../../../shared/doi.util';
import { OscrisImpactMetricsComponent } from '../../../../shared/impact-metrics/impact-metrics.component';
import { OscrisRelatedDocumentsComponent } from '../../../../shared/related-documents/related-documents.component';

/**
 * Ficha de documento de OSCRIS. Reutiliza los componentes de campo de DSpace y los dispone según el diseño:
 * cabecera (badges, título, autores, datos clave y acciones), resumen con palabras clave y, en el lateral,
 * métricas de impacto y documentos relacionados.
 */
@listableObjectComponent('Publication', ViewMode.StandalonePage, Context.Any, 'oscris')
@Component({
  selector: 'ds-publication',
  styleUrls: ['./publication.component.scss'],
  templateUrl: './publication.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    AttachmentSectionComponent,
    CollectionsComponent,
    DsoEditMenuComponent,
    GenericItemPageFieldComponent,
    GeospatialItemPageFieldComponent,
    ItemPageAbstractFieldComponent,
    ItemPageLicenseFieldComponent,
    ItemPageUriFieldComponent,
    MiradorViewerComponent,
    OscrisImpactMetricsComponent,
    OscrisRelatedDocumentsComponent,
    RelatedItemsComponent,
    RouterLink,
    ThemedBadgesComponent,
    ThemedFileDownloadLinkComponent,
    ThemedFileSectionComponent,
    ThemedMediaViewerComponent,
    ThemedMetadataRepresentationListComponent,
    ThemedResultsBackButtonComponent,
    TranslateModule,
  ],
})
export class PublicationComponent extends BaseComponent implements OnInit {

  protected nameService = inject(DSONameService);
  protected bitstreamService = inject(BitstreamDataService);
  protected notifications = inject(NotificationsService);
  protected translate = inject(TranslateService);
  protected nativeWindow = inject<NativeWindowRef>(NativeWindowService);

  title: string;
  /** DOI limpio (10.xxxx/yyyy), o null */
  doi: string | null;
  issued: string | null;
  journal: string | null;
  publisher: string | null;
  keywords: string[];
  /** Cita ya registrada en el ítem (dc.identifier.citation); OSCRIS no genera citas */
  citation: string | null;
  /** Fichero principal del ítem (o el primero del bundle ORIGINAL), para el botón de descarga */
  mainFile$: Observable<Bitstream | null>;

  readonly showCitation = signal(false);

  ngOnInit(): void {
    super.ngOnInit();
    this.title = this.nameService.getName(this.object);
    this.doi = extractDoi(this.object.firstMetadataValue('dc.identifier.doi'));
    this.issued = this.object.firstMetadataValue('dc.date.issued') ?? null;
    this.journal = this.object.firstMetadataValue('journal.title') ?? this.object.firstMetadataValue('dc.relation.ispartof') ?? null;
    this.publisher = this.object.firstMetadataValue('dc.publisher') ?? null;
    this.keywords = this.object.allMetadataValues('dc.subject');
    this.citation = this.object.firstMetadataValue('dc.identifier.citation') ?? null;

    this.mainFile$ = this.bitstreamService.findPrimaryBitstreamByItemAndName(this.object, 'ORIGINAL').pipe(
      defaultIfEmpty(null),
      switchMap((primary) => primary ? of(primary) : this.bitstreamService
        .findAllByItemAndBundleName(this.object, 'ORIGINAL', { elementsPerPage: 1 }).pipe(
          getFirstCompletedRemoteData(),
          map((rd) => rd.hasSucceeded ? (rd.payload?.page?.[0] ?? null) : null),
        )),
    );
  }

  /**
   * Comparte la URL de la ficha con el menú nativo del dispositivo o, si no existe, la copia al portapapeles.
   */
  async share(): Promise<void> {
    const win = this.nativeWindow.nativeWindow;
    const url = win.location.href;
    try {
      if (win.navigator.share) {
        await win.navigator.share({ title: this.title, url });
      } else {
        await win.navigator.clipboard.writeText(url);
        this.notifications.success(this.translate.instant('oscris.document.share.copied'));
      }
    } catch {
      // El usuario canceló el menú de compartir o el navegador bloqueó el portapapeles: no hay nada que hacer
    }
  }
}
