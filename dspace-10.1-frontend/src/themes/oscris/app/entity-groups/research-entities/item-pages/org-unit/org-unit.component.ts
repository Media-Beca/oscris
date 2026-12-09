import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DSONameService } from '@dspace/core/breadcrumbs/dso-name.service';
import {
  NativeWindowRef,
  NativeWindowService,
} from '@dspace/core/services/window.service';
import { Context } from '@dspace/core/shared/context.model';
import { SearchFilter } from '@dspace/core/shared/search/models/search-filter.model';
import { ViewMode } from '@dspace/core/shared/view-mode.model';
import { TranslateModule } from '@ngx-translate/core';
import { Observable } from 'rxjs';

import { OrgUnitComponent as BaseComponent } from '../../../../../../../app/entity-groups/research-entities/item-pages/org-unit/org-unit.component';
import { DsoEditMenuComponent } from '../../../../../../../app/shared/dso-page/dso-edit-menu/dso-edit-menu.component';
import { listableObjectComponent } from '../../../../../../../app/shared/object-collection/shared/listable-object/listable-object.decorator';
import { ThemedResultsBackButtonComponent } from '../../../../../../../app/shared/results-back-button/themed-results-back-button.component';
import { ThemedThumbnailComponent } from '../../../../../../../app/thumbnail/themed-thumbnail.component';
import { OscrisStatsService } from '../../../../shared/oscris-stats.service';
import { OscrisRelatedListComponent } from '../../../../shared/related-list/related-list.component';
import { OscrisStatCardComponent } from '../../../../shared/stat-card/stat-card.component';

/**
 * Ficha de institución de OSCRIS: cabecera con logo, país y enlace ROR; conteos de documentos, proyectos
 * e investigadores y documentos recientes. Los investigadores se ven en su búsqueda, desde la tarjeta con su cifra. El
 * botón de exportar abre el diálogo de impresión del navegador (guardar como PDF) con una hoja de estilos de impresión limpia.
 */
@listableObjectComponent('OrgUnit', ViewMode.StandalonePage, Context.Any, 'oscris')
@Component({
  selector: 'ds-org-unit',
  styleUrls: ['./org-unit.component.scss'],
  templateUrl: './org-unit.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    DsoEditMenuComponent,
    OscrisRelatedListComponent,
    OscrisStatCardComponent,
    RouterLink,
    ThemedResultsBackButtonComponent,
    ThemedThumbnailComponent,
    TranslateModule,
  ],
})
export class OrgUnitComponent extends BaseComponent implements OnInit {

  protected nameService = inject(DSONameService);
  protected nativeWindow = inject<NativeWindowRef>(NativeWindowService);
  private readonly stats = inject(OscrisStatsService);

  name: string;
  description: string | null;
  country: string | null;
  /** "Ciudad, País" con lo que conste */
  location: string | null;
  /** Enlace de Google Maps para la ubicación, o null si no hay ubicación */
  mapsUrl: string | null;
  founded: string | null;
  /** Identificador ROR (p. ej. 02xq50n15), o null */
  ror: string | null;

  documentsCount: number;
  projectsCount: number;
  researchersCount: number;
  /** Tesis de la institución (documentos con dc.type Thesis), contadas en el índice */
  thesesCount$: Observable<number | null>;
  /** Búsquedas a las que llevan las tarjetas KPI */
  documentsParams: { [key: string]: string };
  profilesParams: { [key: string]: string };
  thesesParams: { [key: string]: string };
  projectsParams: { [key: string]: string };

  ngOnInit(): void {
    super.ngOnInit();
    this.name = this.nameService.getName(this.object);
    this.description = this.object.firstMetadataValue('dc.description') ?? null;
    this.country = this.object.firstMetadataValue('organization.address.addressCountry') ?? null;
    const city = this.object.firstMetadataValue('organization.address.addressLocality');
    this.location = [city, this.country].filter(Boolean).join(', ') || null;
    this.mapsUrl = this.location
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(this.location)}`
      : null;
    this.founded = this.object.firstMetadataValue('organization.foundingDate')?.match(/\d{4}/)?.[0] ?? null;
    const rorValue = this.object.firstMetadataValue('organization.identifier.ror');
    this.ror = rorValue?.match(/ror\.org\/([a-z0-9]+)/i)?.[1] ?? (rorValue && /^[a-z0-9]{9}$/i.test(rorValue) ? rorValue : null);

    const uuid = this.object.uuid;
    this.documentsCount = this.object.allMetadataValues('relation.isPublicationOfOrgUnit').length;
    this.projectsCount = this.object.allMetadataValues('relation.isProjectOfOrgUnit').length;
    this.researchersCount = this.object.allMetadataValues('relation.isPersonOfOrgUnit').length;
    this.documentsParams = { 'configuration': 'default-relationships', 'f.isOrgUnitOfPublication': `${uuid},equals` };
    this.profilesParams = { 'configuration': 'person-relationships', 'f.isOrgUnitOfPerson': `${uuid},equals` };
    this.thesesParams = { ...this.documentsParams, 'query': 'dc.type:Thesis' };
    this.projectsParams = { 'configuration': 'project-relationships', 'f.isOrgUnitOfProject': `${uuid},equals` };
    this.thesesCount$ = this.stats.count(
      'default-relationships',
      [new SearchFilter('f.isOrgUnitOfPublication', [uuid], 'equals')],
      'dc.type:Thesis',
    );
  }

  print(): void {
    this.nativeWindow.nativeWindow.print();
  }
}
