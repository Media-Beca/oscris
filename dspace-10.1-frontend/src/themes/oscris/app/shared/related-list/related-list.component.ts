import { AsyncPipe } from '@angular/common';
import {
  Component,
  Input,
  OnInit,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DSONameService } from '@dspace/core/breadcrumbs/dso-name.service';
import { getDSORoute } from '@dspace/core/router/utils/dso-route.utils';
import { DSpaceObject } from '@dspace/core/shared/dspace-object.model';
import { Item } from '@dspace/core/shared/item.model';
import { SearchFilter } from '@dspace/core/shared/search/models/search-filter.model';
import { TranslateModule } from '@ngx-translate/core';
import { Observable } from 'rxjs';

import { OscrisDocumentCardComponent } from '../document-card/document-card.component';
import { OscrisStatsService } from '../oscris-stats.service';

export type RelatedListLayout = 'documents' | 'projects' | 'people';

/**
 * Lista de entidades relacionadas con el ítem actual (los documentos de un investigador, los proyectos de una
 * institución, etc.). Usa las configuraciones "*-relationships" del backend, con el filtro de la relación.
 * Siempre incluye el enlace "ver todos" a la búsqueda completa con ese mismo filtro.
 */
@Component({
  selector: 'ds-oscris-related-list',
  templateUrl: './related-list.component.html',
  styleUrls: ['./related-list.component.scss'],
  imports: [
    AsyncPipe,
    OscrisDocumentCardComponent,
    RouterLink,
    TranslateModule,
  ],
})
export class OscrisRelatedListComponent implements OnInit {

  /** Configuración de discovery, p. ej. "default-relationships" o "project-relationships" */
  @Input() configuration: string;

  /** Nombre del filtro de relación, p. ej. "isAuthorOfPublication" */
  @Input() filterName: string;

  /** UUID del ítem del que se listan las relaciones */
  @Input() uuid: string;

  @Input() layout: RelatedListLayout = 'documents';

  @Input() size = 5;

  /** Nombre de la entidad de la ficha, para titular la búsqueda a la que lleva "ver todos" */
  @Input() entityTitle: string | null = null;

  /** Clave i18n del mensaje cuando no hay resultados */
  @Input() emptyKey = 'oscris.related-list.empty';

  items$: Observable<DSpaceObject[]>;
  viewAllParams: { [key: string]: string };

  constructor(
    protected stats: OscrisStatsService,
    protected nameService: DSONameService,
  ) {
  }

  ngOnInit(): void {
    this.items$ = this.stats.top(this.configuration, this.size, [new SearchFilter(`f.${this.filterName}`, [this.uuid], 'equals')]);
    this.viewAllParams = { configuration: this.configuration, [`f.${this.filterName}`]: `${this.uuid},equals` };
    if (this.entityTitle) {
      this.viewAllParams.entityTitle = this.entityTitle;
    }
  }

  asItem(dso: DSpaceObject): Item {
    return dso as Item;
  }

  name(dso: DSpaceObject): string {
    return this.nameService.getName(dso);
  }

  route(dso: DSpaceObject): string {
    return getDSORoute(dso);
  }

  description(dso: DSpaceObject): string {
    return dso.firstMetadataValue('dc.description.abstract') ?? dso.firstMetadataValue('dc.description') ?? '';
  }

  jobTitle(dso: DSpaceObject): string {
    return dso.firstMetadataValue('person.jobTitle') ?? '';
  }
}
