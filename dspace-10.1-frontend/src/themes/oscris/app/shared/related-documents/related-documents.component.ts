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
import {
  from,
  Observable,
} from 'rxjs';
import {
  concatMap,
  first,
  map,
} from 'rxjs/operators';

import { OscrisStatsService } from '../oscris-stats.service';

/** Cuántos documentos relacionados se muestran */
const RELATED_SIZE = 3;

/** Cuántos temas del documento se prueban, en orden, hasta encontrar alguno compartido */
const MAX_SUBJECTS = 5;

interface RelatedResult {
  /** Tema compartido por los documentos */
  subject: string;
  documents: DSpaceObject[];
}

/**
 * Tarjeta "Related Documents" de la ficha: otros documentos que comparten algún tema (dc.subject) con el actual.
 * Se prueban los temas en orden y se usa el primero que tenga otros documentos. Si ninguno, la tarjeta no se muestra.
 */
@Component({
  selector: 'ds-oscris-related-documents',
  templateUrl: './related-documents.component.html',
  styleUrls: ['./related-documents.component.scss'],
  imports: [
    AsyncPipe,
    RouterLink,
    TranslateModule,
  ],
})
export class OscrisRelatedDocumentsComponent implements OnInit {

  @Input() item: Item;

  related$: Observable<RelatedResult | null>;

  constructor(
    protected stats: OscrisStatsService,
    protected nameService: DSONameService,
  ) {
  }

  ngOnInit(): void {
    const subjects = this.item.allMetadataValues('dc.subject').slice(0, MAX_SUBJECTS);
    this.related$ = from(subjects).pipe(
      // Se piden uno más por si el propio documento aparece en los resultados
      concatMap((subject) => this.stats
        .top('publication', RELATED_SIZE + 1, [new SearchFilter('f.subject', [subject], 'equals')])
        .pipe(map((items) => ({
          subject,
          documents: items.filter((other) => other.uuid !== this.item.uuid).slice(0, RELATED_SIZE),
        })))),
      first((result) => result.documents.length > 0, null),
    );
  }

  name(dso: DSpaceObject): string {
    return this.nameService.getName(dso);
  }

  route(dso: DSpaceObject): string {
    return getDSORoute(dso);
  }

  /** "Revista o editorial • año", con lo que haya disponible */
  source(dso: DSpaceObject): string {
    const origin = dso.firstMetadataValue('journal.title') ?? dso.firstMetadataValue('dc.publisher');
    const year = dso.firstMetadataValue('dc.date.issued')?.match(/\d{4}/)?.[0];
    return [origin, year].filter(Boolean).join(' • ');
  }
}
