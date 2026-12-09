import { Injectable } from '@angular/core';
import {
  SortDirection,
  SortOptions,
} from '@dspace/core/cache/models/sort-options.model';
import { PaginationComponentOptions } from '@dspace/core/pagination/pagination-component-options.model';
import { DSpaceObject } from '@dspace/core/shared/dspace-object.model';
import {
  getFirstCompletedRemoteData,
  getFirstSucceededRemoteDataPayload,
} from '@dspace/core/shared/operators';
import { PaginatedSearchOptions } from '@dspace/core/shared/search/models/paginated-search-options.model';
import { SearchFilter } from '@dspace/core/shared/search/models/search-filter.model';
import { SearchFilterConfig } from '@dspace/core/shared/search/models/search-filter-config.model';
import { SearchResult } from '@dspace/core/shared/search/models/search-result.model';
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
import { SearchService } from 'src/app/shared/search/search.service';
import { SearchConfigurationService } from 'src/app/shared/search/search-configuration.service';

/** Máximo de años que se consultan de una vez en un rango */
const MAX_YEARS = 40;

/** Filtro de DSpace por año de publicación, con extremos incluidos */
export function yearFilter(fromYear: number, toYear: number): SearchFilter {
  return new SearchFilter('f.dateIssued', [`[${fromYear} TO ${toYear}]`], 'equals');
}

/** Valor de una faceta: etiqueta y número de resultados */
export interface FacetCount {
  label: string;
  count: number;
}

/** Número de documentos de un año */
export interface YearCount {
  year: number;
  count: number;
}

/**
 * Consultas de solo lectura sobre el índice de discovery que alimentan las estadísticas de la home.
 * Usa las configuraciones de búsqueda por entidad que ya define el backend (publication, person, project, orgunit).
 */
@Injectable({ providedIn: 'root' })
export class OscrisStatsService {

  constructor(
    protected searchService: SearchService,
    protected searchConfigurationService: SearchConfigurationService,
  ) {
  }

  /**
   * Número total de resultados de una configuración de discovery, o null si la consulta falla.
   * Opcionalmente restringido por filtros (p. ej. un rango de fechas) y por una consulta de Solr.
   */
  count(configuration: string, filters?: SearchFilter[], query?: string): Observable<number | null> {
    return this.searchService.search(this.options(configuration, 1, filters, undefined, query)).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => rd.hasSucceeded ? rd.payload.totalElements : null),
      catchError(() => of(null)),
    );
  }

  /**
   * Primeros resultados de una configuración de discovery, en el orden por defecto (relevancia).
   * No se fuerza un campo de orden: cada configuración del backend admite campos distintos.
   * Opcionalmente restringido por filtros (p. ej. un tema).
   */
  top(configuration: string, size: number, filters?: SearchFilter[]): Observable<DSpaceObject[]> {
    return this.searchService.search(this.options(configuration, size, filters)).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => rd.hasSucceeded ? rd.payload.page.map((result: SearchResult<DSpaceObject>) => result.indexableObject) : []),
      catchError(() => of([])),
    );
  }

  /**
   * Documentos por año para los últimos `years` años con datos (una consulta por año).
   * El rango sale de la faceta de fecha del propio backend, así no hay años fijos en el código.
   */
  documentsPerYear(configuration: string, years: number): Observable<YearCount[]> {
    return this.topFacetValues(configuration, 'dateIssued', 50).pipe(
      map((values) => this.yearRange(values)),
      switchMap((range) => {
        if (!range) {
          return of([] as YearCount[]);
        }
        const first = Math.max(range.min, range.max - years + 1);
        const list = Array.from({ length: range.max - first + 1 }, (_, i) => first + i);
        return forkJoin(list.map((year) =>
          this.count(configuration, [yearFilter(year, year)]).pipe(
            map((count) => ({ year, count: count ?? 0 })),
          ),
        ));
      }),
      catchError(() => of([] as YearCount[])),
    );
  }

  /**
   * Documentos por año para un rango de años dado (una consulta por año). Con más de `MAX_YEARS` años se muestran los
   * últimos, para no lanzar decenas de consultas.
   */
  documentsInYears(configuration: string, fromYear: number, toYear: number): Observable<YearCount[]> {
    const first = Math.max(fromYear, toYear - MAX_YEARS + 1);
    const list = Array.from({ length: Math.max(toYear - first + 1, 0) }, (_, i) => first + i);
    if (list.length === 0) {
      return of([] as YearCount[]);
    }
    return forkJoin(list.map((year) =>
      this.count(configuration, [yearFilter(year, year)]).pipe(
        map((count) => ({ year, count: count ?? 0 })),
      ),
    ));
  }

  /**
   * Investigadores con publicaciones en cada uno de los años dados. Cada persona lleva en `dc.coverage.temporal` los años
   * en que publicó (lo escribe la importación de OpenAlex), y con eso basta una consulta de Solr por año: el índice de
   * discovery no tiene otra forma de agrupar personas por año.
   */
  peoplePerYear(configuration: string, years: number[]): Observable<YearCount[]> {
    if (years.length === 0) {
      return of([] as YearCount[]);
    }
    return forkJoin(years.map((year) =>
      this.countQuery(configuration, `dc.coverage.temporal:${year}`).pipe(
        map((count) => ({ year, count: count ?? 0 })),
      ),
    ));
  }

  /** Número de resultados de una configuración para una consulta de Solr, o null si la consulta falla */
  countQuery(configuration: string, query: string): Observable<number | null> {
    return this.searchService.search(this.options(configuration, 1, undefined, undefined, query)).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => rd.hasSucceeded ? rd.payload.totalElements : null),
      catchError(() => of(null)),
    );
  }

  /**
   * Los valores de faceta con más resultados (p. ej. los temas con más documentos), opcionalmente dentro de un
   * conjunto de filtros (p. ej. un rango de años).
   */
  topFacetValues(configuration: string, filterName: string, size: number, filters?: SearchFilter[]): Observable<FacetCount[]> {
    return this.filterConfig(configuration, filterName).pipe(
      switchMap((config) => {
        if (!config) {
          return of([] as FacetCount[]);
        }
        // pageSize (facetLimit) lo define el backend por faceta; se amplía solo para esta consulta
        const sized = Object.assign(new SearchFilterConfig(), config, { pageSize: size });
        return this.searchService.getFacetValuesFor(sized, 1, this.options(configuration, size, filters)).pipe(
          getFirstCompletedRemoteData(),
          map((rd) => rd.hasSucceeded
            ? rd.payload.page.map((value) => ({ label: value.label, count: value.count }))
            : []),
        );
      }),
      catchError(() => of([] as FacetCount[])),
    );
  }

  /**
   * Configuración de una faceta del backend, o null si no existe.
   */
  protected filterConfig(configuration: string, name: string): Observable<SearchFilterConfig | null> {
    return this.searchConfigurationService.getConfig(undefined, configuration).pipe(
      getFirstSucceededRemoteDataPayload(),
      map((filters) => filters.find((filter) => filter.name === name) ?? null),
      catchError(() => of(null)),
    );
  }

  /**
   * Primer y último año a partir de las etiquetas de la faceta de fecha ("1996 - 1999", "2020 - 2024", "2018").
   * El backend no expone el mínimo y máximo de la faceta, pero sí estos rangos.
   */
  protected yearRange(values: FacetCount[]): { min: number, max: number } | null {
    const years = values
      .flatMap((value) => value.label.match(/\d{4}/g) ?? [])
      .map((year) => parseInt(year, 10));
    return years.length ? { min: Math.min(...years), max: Math.max(...years) } : null;
  }

  /**
   * Elementos más recientes de una configuración de discovery, por fecha de publicación. No se usa la fecha de alta: en una
   * carga masiva lo último que entra pueden ser los documentos más antiguos.
   */
  latest(configuration: string, size: number): Observable<DSpaceObject[]> {
    const sort = new SortOptions('dc.date.issued', SortDirection.DESC);
    return this.searchService.search(this.options(configuration, size, undefined, sort)).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => rd.hasSucceeded ? rd.payload.page.map((result: SearchResult<DSpaceObject>) => result.indexableObject) : []),
      catchError(() => of([])),
    );
  }

  protected options(configuration: string, pageSize: number, filters?: SearchFilter[], sort?: SortOptions, query?: string): PaginatedSearchOptions {
    return new PaginatedSearchOptions({
      configuration,
      query,
      filters,
      sort,
      pagination: Object.assign(new PaginationComponentOptions(), {
        id: `oscris-${configuration}-${pageSize}`,
        pageSize,
        currentPage: 1,
      }),
    });
  }
}
