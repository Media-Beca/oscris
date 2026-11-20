import {
  inject,
  Injectable,
} from '@angular/core';
import { ConfigurationDataService } from '@dspace/core/data/configuration-data.service';
import { PaginationComponentOptions } from '@dspace/core/pagination/pagination-component-options.model';
import { DSpaceObject } from '@dspace/core/shared/dspace-object.model';
import { getFirstCompletedRemoteData } from '@dspace/core/shared/operators';
import { PaginatedSearchOptions } from '@dspace/core/shared/search/models/paginated-search-options.model';
import {
  forkJoin,
  Observable,
  of,
} from 'rxjs';
import {
  catchError,
  map,
  switchMap,
} from 'rxjs/operators';

import { SearchService } from '../../../../../../app/shared/search/search.service';

/** Máximo de ítems por defecto, el mismo que aplica DSpace al exportar a CSV (bulkedit.export.max.items) */
const DEFAULT_LIMIT = 500;

/** Resultados que se piden por página al servidor (su máximo es 100) */
const PAGE_SIZE = 100;

/**
 * Recoge los ítems de una búsqueda para exportarlos en el navegador (RIS y BibTeX). DSpace solo exporta a CSV, y como
 * proceso del servidor solo para administradores; estos formatos se generan con los mismos resultados que ve cualquiera.
 */
@Injectable({ providedIn: 'root' })
export class CitationExportService {

  private readonly searchService = inject(SearchService);
  private readonly configurationService = inject(ConfigurationDataService);

  /** Máximo de ítems que se exportan: el mismo que el del CSV, para que el aviso valga para todos los formatos */
  limit(): Observable<number> {
    return this.configurationService.findByPropertyName('bulkedit.export.max.items').pipe(
      getFirstCompletedRemoteData(),
      map((rd) => Number(rd.payload?.values?.[0]) || DEFAULT_LIMIT),
      catchError(() => of(DEFAULT_LIMIT)),
    );
  }

  /** Los primeros `limit` ítems de la búsqueda, con sus metadatos. Falla si el servidor no responde */
  items(options: PaginatedSearchOptions, limit: number): Observable<DSpaceObject[]> {
    const size = Math.min(limit, PAGE_SIZE);
    return this.page(options, size, 1).pipe(
      // Con el total de la primera página, el resto se pide a la vez
      switchMap((first) => {
        const pages = Math.ceil(Math.min(first.totalElements, limit) / size);
        const rest = Array.from({ length: Math.max(pages - 1, 0) }, (_, index) => this.page(options, size, index + 2));
        return (rest.length ? forkJoin(rest) : of([] as typeof first[])).pipe(map((others) => [first, ...others]));
      }),
      map((payloads) => payloads
        .reduce((all, payload) => all.concat(payload.page.map((result) => result.indexableObject)), [] as DSpaceObject[])
        .slice(0, limit)),
    );
  }

  private page(options: PaginatedSearchOptions, size: number, currentPage: number) {
    const pagination = Object.assign(new PaginationComponentOptions(), { id: 'oscris-export', pageSize: size, currentPage });
    const pageOptions = new PaginatedSearchOptions({
      configuration: options.configuration,
      scope: options.scope,
      query: options.query,
      dsoTypes: options.dsoTypes,
      filters: options.filters,
      fixedFilter: options.fixedFilter,
      sort: options.sort,
      pagination,
    });
    return this.searchService.search(pageOptions).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => {
        if (!rd.hasSucceeded) {
          throw new Error(`La búsqueda para exportar falló (${rd.statusCode})`);
        }
        return rd.payload;
      }),
    );
  }
}
