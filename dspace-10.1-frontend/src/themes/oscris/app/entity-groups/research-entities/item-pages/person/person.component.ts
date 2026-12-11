import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DSONameService } from '@dspace/core/breadcrumbs/dso-name.service';
import { Context } from '@dspace/core/shared/context.model';
import { ViewMode } from '@dspace/core/shared/view-mode.model';
import { TranslateModule } from '@ngx-translate/core';
import {
  map,
  Observable,
  startWith,
} from 'rxjs';

import { PersonComponent as BaseComponent } from '../../../../../../../app/entity-groups/research-entities/item-pages/person/person.component';
import { DsoEditMenuComponent } from '../../../../../../../app/shared/dso-page/dso-edit-menu/dso-edit-menu.component';
import { listableObjectComponent } from '../../../../../../../app/shared/object-collection/shared/listable-object/listable-object.decorator';
import { ThemedResultsBackButtonComponent } from '../../../../../../../app/shared/results-back-button/themed-results-back-button.component';
import { ThemedThumbnailComponent } from '../../../../../../../app/thumbnail/themed-thumbnail.component';
import { OscrisAffiliationsCardComponent } from '../../../../shared/affiliations/affiliations-card.component';
import { OscrisAffiliationsService } from '../../../../shared/affiliations/affiliations.service';
import { OscrisAuthorOutputChartComponent } from '../../../../shared/author-output/author-output-chart.component';
import { OscrisCitationsCardComponent } from '../../../../shared/citations/citations-card.component';
import { OscrisRelatedListComponent } from '../../../../shared/related-list/related-list.component';
import { OscrisCvDownloadButtonComponent } from '../../../../shared/researcher-cv/cv-download-button.component';
import { CvPersonInput } from '../../../../shared/researcher-cv/researcher-cv.service';
import { OscrisStatCardComponent } from '../../../../shared/stat-card/stat-card.component';

/**
 * Ficha de investigador de OSCRIS: cabecera con foto, cargo y enlaces (ORCID, correo); columna lateral con
 * descripción, conteos, proyectos e instituciones; y los documentos del investigador como tarjetas.
 * Los conteos salen de las relaciones del propio ítem; no hay métricas de citas porque DSpace no las tiene.
 */
@listableObjectComponent('Person', ViewMode.StandalonePage, Context.Any, 'oscris')
@Component({
  selector: 'ds-person',
  styleUrls: ['./person.component.scss'],
  templateUrl: './person.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    DsoEditMenuComponent,
    OscrisAffiliationsCardComponent,
    OscrisAuthorOutputChartComponent,
    OscrisCitationsCardComponent,
    OscrisCvDownloadButtonComponent,
    OscrisRelatedListComponent,
    OscrisStatCardComponent,
    RouterLink,
    ThemedResultsBackButtonComponent,
    ThemedThumbnailComponent,
    TranslateModule,
  ],
})
export class PersonComponent extends BaseComponent implements OnInit {

  protected nameService = inject(DSONameService);
  private readonly affiliationsService = inject(OscrisAffiliationsService);

  /**
   * Institución actual de la cabecera: la primera vigente de la trayectoria (ORCID u OpenAlex); si ninguna fuente la da,
   * la de OSCRIS (person.affiliation.name). Empieza con la de OSCRIS (también en SSR) y se actualiza al conocerse.
   */
  currentAffiliation$: Observable<string | null>;

  name: string;
  jobTitle: string | null;
  /** Primera institución a la que está vinculado (person.affiliation.name), si consta */
  affiliation: string | null;
  description: string | null;
  keywords: string[];
  email: string | null;
  /** Identificador ORCID limpio (0000-0000-0000-0000), o null */
  orcid: string | null;
  /** Identificador del perfil de Google Scholar (person.identifier.gsid, solo el código del parámetro `user`), o null */
  scholarId: string | null;
  /** Perfil de Google Scholar o, si no consta, la búsqueda del autor por su nombre */
  scholarUrl: string | null;
  /** Identificador de autor de OpenAlex (dc.identifier.openalex, "A123..."), para el gráfico de publicaciones por año */
  openalexId: string | null;

  documentsCount: number;
  projectsCount: number;
  institutionsCount: number;
  /** Nombres de las instituciones del perfil en OSCRIS (sin fechas) */
  affiliationNames: string[];

  /** Búsquedas con la lista completa de cada indicador (las abren las tarjetas) */
  documentsParams: Record<string, string>;
  projectsParams: Record<string, string>;
  institutionsParams: Record<string, string>;

  /** Datos de la ficha para el CV en PDF */
  cvPerson: CvPersonInput;

  ngOnInit(): void {
    super.ngOnInit();
    this.name = this.nameService.getName(this.object);
    this.jobTitle = this.object.firstMetadataValue('person.jobTitle') ?? null;
    this.affiliation = this.object.firstMetadataValue('person.affiliation.name') ?? null;
    this.description = this.object.firstMetadataValue('dc.description') ?? null;
    this.keywords = this.object.allMetadataValues('dc.subject');
    this.email = this.object.firstMetadataValue('person.email') ?? null;
    this.orcid = this.object.firstMetadataValue('person.identifier.orcid')?.match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/)?.[0] ?? null;
    // Acepta el código solo o la dirección completa del perfil (…/citations?user=CÓDIGO)
    const gsid = this.object.firstMetadataValue('person.identifier.gsid') ?? '';
    this.scholarId = gsid.match(/user=([\w-]{12})/)?.[1] ?? gsid.match(/^\s*([\w-]{12})\s*$/)?.[1] ?? null;
    this.scholarUrl = this.scholarId
      ? `https://scholar.google.com/citations?user=${this.scholarId}`
      // Sin el operador author:"…": con el nombre a secas Google Académico muestra arriba el bloque «Perfiles de usuario» si existe
      : this.name ? `https://scholar.google.com/scholar?q=${encodeURIComponent(this.name)}` : null;

    this.openalexId = this.object.firstMetadataValue('dc.identifier.openalex')?.match(/A\d+/)?.[0] ?? null;
    this.currentAffiliation$ = this.affiliationsService.byPerson$(this.orcid, this.openalexId).pipe(
      map((list) => list?.find((a) => a.current)?.name ?? this.affiliation),
      startWith(this.affiliation),
    );

    this.documentsCount = this.object.allMetadataValues('relation.isPublicationOfAuthor').length;
    this.projectsCount = this.object.allMetadataValues('relation.isProjectOfPerson').length;
    this.institutionsCount = this.object.allMetadataValues('relation.isOrgUnitOfPerson').length;
    // El título de la búsqueda es el nombre del investigador (entityTitle, como en "Ver todos" de los documentos)
    const uuid = this.object.uuid;
    this.documentsParams = { 'configuration': 'default-relationships', 'f.isAuthorOfPublication': `${uuid},equals`, 'entityTitle': this.name };
    this.projectsParams = { 'configuration': 'project-relationships', 'f.isPersonOfProject': `${uuid},equals`, 'entityTitle': this.name };
    this.institutionsParams = { 'configuration': 'orgunit', 'f.isPersonOfOrgUnit': `${uuid},equals`, 'entityTitle': this.name };

    this.affiliationNames = Array.from(new Set([
      this.affiliation,
      ...this.object.allMetadataValues('person.contributor.other'),
    ].map((name) => name?.trim()).filter((name): name is string => !!name)));

    this.cvPerson = {
      item: this.object,
      name: this.name,
      jobTitle: this.jobTitle,
      orcid: this.orcid,
      // En el CV solo el perfil de Google Scholar, no la búsqueda por nombre
      scholarUrl: this.scholarId ? this.scholarUrl : null,
      email: this.email,
      description: this.description,
      keywords: this.keywords,
      documentsCount: this.documentsCount,
      openalexId: this.openalexId,
      affiliationNames: this.affiliationNames,
      profileUrl: this.object.firstMetadataValue('dc.identifier.uri') ?? '',
    };
  }
}
