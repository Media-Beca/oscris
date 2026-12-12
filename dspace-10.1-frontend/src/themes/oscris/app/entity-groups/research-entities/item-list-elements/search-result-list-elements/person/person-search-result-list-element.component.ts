import { AsyncPipe } from '@angular/common';
import {
  Component,
  inject,
  OnInit,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Context } from '@dspace/core/shared/context.model';
import { ViewMode } from '@dspace/core/shared/view-mode.model';
import {
  TranslateModule,
  TranslateService,
} from '@ngx-translate/core';
import {
  map,
  Observable,
  startWith,
} from 'rxjs';

import { PersonSearchResultListElementComponent as BaseComponent } from '../../../../../../../../app/entity-groups/research-entities/item-list-elements/search-result-list-elements/person/person-search-result-list-element.component';
import { MetadataDirective } from '../../../../../../../../app/shared/metadata.directive';
import { listableObjectComponent } from '../../../../../../../../app/shared/object-collection/shared/listable-object/listable-object.decorator';
import { ThemedThumbnailComponent } from '../../../../../../../../app/thumbnail/themed-thumbnail.component';
import { OscrisAuthorSummaryService } from '../../../../../shared/author-summary/author-summary.service';
import {
  countryName,
  REGION_COUNTRIES,
} from '../../../../../shared/region-map/region-countries';

/** Línea de datos bajo el nombre: país (con bandera si es del Caribe), institución e índices h e i10 */
export interface PersonMeta {
  country: string | null;
  flag: string | null;
  institution: string | null;
  hIndex: number | null;
  i10Index: number | null;
}

/**
 * Resultado de búsqueda de un perfil: tarjeta con avatar, nombre, cargo, una línea con país, institución e índices
 * h e i10 (OpenAlex, pedidos en lote para toda la página) y conteos de documentos, proyectos e instituciones.
 */
@listableObjectComponent('PersonSearchResult', ViewMode.ListElement, Context.Any, 'oscris')
@listableObjectComponent('PersonSearchResult', ViewMode.GridElement, Context.Any, 'oscris')
@Component({
  selector: 'ds-person-search-result-list-element',
  styleUrls: ['./person-search-result-list-element.component.scss'],
  templateUrl: './person-search-result-list-element.component.html',
  imports: [
    AsyncPipe,
    MetadataDirective,
    RouterLink,
    ThemedThumbnailComponent,
    TranslateModule,
  ],
})
export class PersonSearchResultListElementComponent extends BaseComponent implements OnInit {

  private readonly summaries = inject(OscrisAuthorSummaryService);
  private readonly translateService = inject(TranslateService);

  meta$: Observable<PersonMeta>;

  ngOnInit(): void {
    super.ngOnInit();
    // Mientras llega OpenAlex (o si no tiene datos), la institución de OSCRIS
    const fallback: PersonMeta = {
      country: null, flag: null, institution: this.dso.firstMetadataValue('person.affiliation.name') ?? null, hIndex: null, i10Index: null,
    };
    this.meta$ = this.summaries.summary$(this.dso.firstMetadataValue('dc.identifier.openalex')).pipe(
      map((summary) => summary ? {
        ...this.country(summary.countryCode),
        institution: summary.institution ?? fallback.institution,
        hIndex: summary.hIndex,
        i10Index: summary.i10Index,
      } : fallback),
      startWith(fallback),
    );
  }

  get jobTitle(): string | null {
    return this.dso.firstMetadataValue('person.jobTitle') ?? null;
  }

  get documents(): number {
    return this.dso.allMetadataValues('relation.isPublicationOfAuthor').length;
  }

  get projects(): number {
    return this.dso.allMetadataValues('relation.isProjectOfPerson').length;
  }

  get institutions(): number {
    return this.dso.allMetadataValues('relation.isOrgUnitOfPerson').length;
  }

  /** Nombre del país en el idioma de la interfaz y bandera si es un país del Caribe de OSCRIS */
  private country(code: string | null): { country: string | null, flag: string | null } {
    if (!code) {
      return { country: null, flag: null };
    }
    const language = this.translateService.getCurrentLang() || 'es';
    const region = REGION_COUNTRIES.find((c) => c.iso2.toUpperCase() === code);
    if (region) {
      return { country: countryName(region, language), flag: `assets/oscris/images/flags/${region.iso2.toLowerCase()}.svg` };
    }
    let name = code;
    try {
      name = new Intl.DisplayNames([language], { type: 'region' }).of(code) ?? code;
    } catch {
      // Navegador sin Intl.DisplayNames: el código ISO
    }
    return { country: name, flag: null };
  }
}
