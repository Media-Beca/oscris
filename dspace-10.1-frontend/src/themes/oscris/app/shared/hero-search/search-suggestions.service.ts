import {
  inject,
  Injectable,
} from '@angular/core';
import { DSONameService } from '@dspace/core/breadcrumbs/dso-name.service';
import { PaginationComponentOptions } from '@dspace/core/pagination/pagination-component-options.model';
import { getItemPageRoute } from '@dspace/core/router/utils/dso-route.utils';
import { DSpaceObjectType } from '@dspace/core/shared/dspace-object-type.model';
import { Item } from '@dspace/core/shared/item.model';
import { getFirstCompletedRemoteData } from '@dspace/core/shared/operators';
import { PaginatedSearchOptions } from '@dspace/core/shared/search/models/paginated-search-options.model';
import { SearchResult } from '@dspace/core/shared/search/models/search-result.model';
import {
  forkJoin,
  Observable,
  of,
} from 'rxjs';
import {
  catchError,
  map,
} from 'rxjs/operators';
import { SearchService } from 'src/app/shared/search/search.service';

import { buildSuggestQuery } from './suggest-query';

/** Sugerencias de cada tipo que se muestran */
export const SUGGESTIONS_PER_TYPE = 4;

export type SuggestionType = 'publication' | 'person' | 'orgunit';

export interface Suggestion {
  type: SuggestionType;
  /** Nombre o título */
  label: string;
  /** Dato secundario: año del documento o país de la institución */
  detail: string | null;
  /** Ficha de la entidad */
  route: string;
}

export interface SuggestionGroup {
  type: SuggestionType;
  /** Clave i18n del título del grupo */
  labelKey: string;
  items: Suggestion[];
}

/** Tipo, configuración de discovery y campo del índice por el que se busca el nombre */
const SOURCES: { type: SuggestionType, labelKey: string, field: string }[] = [
  { type: 'publication', labelKey: 'oscris.suggest.documents', field: 'dc.title' },
  { type: 'person', labelKey: 'oscris.suggest.researchers', field: 'person.familyName' },
  { type: 'orgunit', labelKey: 'oscris.suggest.institutions', field: 'organization.legalName' },
];

/**
 * Sugerencias del buscador de la home: documentos, investigadores e instituciones cuyo nombre contiene una palabra que
 * empieza por lo escrito. Cada tipo es una consulta pequeña al índice de discovery y se lanzan a la vez.
 */
@Injectable({ providedIn: 'root' })
export class OscrisSearchSuggestionsService {

  private readonly searchService = inject(SearchService);
  private readonly nameService = inject(DSONameService);

  /** Grupos con sugerencias (los vacíos no salen). Si una consulta falla, ese tipo simplemente no aparece. */
  suggest(text: string): Observable<SuggestionGroup[]> {
    return forkJoin(SOURCES.map((source) => this.suggestType(text, source))).pipe(
      map((groups) => groups.filter((group) => group.items.length > 0)),
    );
  }

  private suggestType(text: string, source: typeof SOURCES[number]): Observable<SuggestionGroup> {
    const empty: SuggestionGroup = { type: source.type, labelKey: source.labelKey, items: [] };
    const query = buildSuggestQuery(text, source.field);
    if (!query) {
      return of(empty);
    }
    const options = new PaginatedSearchOptions({
      configuration: source.type,
      query,
      dsoTypes: [DSpaceObjectType.ITEM],
      pagination: Object.assign(new PaginationComponentOptions(), {
        id: `oscris-suggest-${source.type}`,
        pageSize: SUGGESTIONS_PER_TYPE,
        currentPage: 1,
      }),
    });
    return this.searchService.search(options).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => rd.hasSucceeded
        ? rd.payload.page.map((result: SearchResult<Item>) => this.toSuggestion(source.type, result.indexableObject))
        : []),
      map((items) => ({ ...empty, items })),
      catchError(() => of(empty)),
    );
  }

  private toSuggestion(type: SuggestionType, item: Item): Suggestion {
    const detail = type === 'publication'
      ? item.firstMetadataValue('dc.date.issued')?.match(/\d{4}/)?.[0]
      : type === 'orgunit' ? item.firstMetadataValue('organization.address.addressCountry') : undefined;
    return {
      type,
      label: this.nameService.getName(item),
      detail: detail ?? null,
      route: getItemPageRoute(item),
    };
  }
}
