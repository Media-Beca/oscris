import {
  inject,
  Injectable,
} from '@angular/core';
import { CommunityDataService } from '@dspace/core/data/community-data.service';
import { PaginationComponentOptions } from '@dspace/core/pagination/pagination-component-options.model';
import { Community } from '@dspace/core/shared/community.model';
import { DSpaceObjectType } from '@dspace/core/shared/dspace-object-type.model';
import { getFirstCompletedRemoteData } from '@dspace/core/shared/operators';
import { PaginatedSearchOptions } from '@dspace/core/shared/search/models/paginated-search-options.model';
import {
  from,
  Observable,
  of,
} from 'rxjs';
import {
  catchError,
  map,
  mergeMap,
  shareReplay,
  switchMap,
  toArray,
} from 'rxjs/operators';

import { SearchService } from '../../../../../app/shared/search/search.service';
import { findRegionCountry } from './region-countries';

/** Consultas de recuento que se lanzan a la vez */
const CONCURRENCY = 6;

/** Documentos que dos países tienen en común (están en la comunidad de los dos) */
export interface CountryLink {
  /** ISO alfa-2 de los dos países, en orden alfabético */
  a: string;
  b: string;
  count: number;
}

/** Comunidad de un país de la región */
export interface CountryCommunity {
  iso2: string;
  uuid: string;
}

export interface RegionLinks {
  communities: CountryCommunity[];
  links: CountryLink[];
}

/**
 * Relaciones entre países para el mapa: un documento que pertenece a dos países no se duplica, se mapea a la colección
 * Documentos de cada uno (mapeo de colecciones de DSpace), así que está en la comunidad de los dos. Los documentos en común
 * de A y B son los de la comunidad A que también están en la B: `location.comm` es el campo del índice con las comunidades
 * de cada ítem. Solo se consultan los pares de países que ya tienen documentos.
 */
@Injectable({ providedIn: 'root' })
export class RegionLinksService {

  private readonly communities = inject(CommunityDataService);
  private readonly searchService = inject(SearchService);

  /** Todas las comunidades de nivel superior; se piden una vez por sesión */
  readonly topCommunities$: Observable<Community[]> = this.communities.findTop({ elementsPerPage: 100, currentPage: 1 }).pipe(
    getFirstCompletedRemoteData(),
    map((rd) => rd.hasSucceeded ? rd.payload.page : []),
    catchError(() => of([] as Community[])),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  /**
   * Comunidades de nivel superior que son países de la región: una por cada país cargado (la comunidad se crea al cargar
   * el país).
   */
  readonly countries$: Observable<CountryCommunity[]> = this.topCommunities$.pipe(
    map((top: Community[]) => top
      .map((community) => ({ iso2: findRegionCountry(community.firstMetadataValue('dc.title') ?? '')?.iso2, uuid: community.uuid }))
      .filter((entry): entry is CountryCommunity => !!entry.iso2)),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  /** Documentos de cada país de la región (0 si su comunidad está creada pero todavía vacía): un país está cargado si tiene alguno */
  readonly counts$: Observable<(CountryCommunity & { count: number })[]> = this.countries$.pipe(
    switchMap((countries) => from(countries).pipe(
      mergeMap((entry) => this.count(entry.uuid).pipe(map((count) => ({ ...entry, count }))), CONCURRENCY),
      toArray(),
    )),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  /** Se calcula una vez por sesión: son decenas de consultas pequeñas */
  readonly links$: Observable<RegionLinks> = this.load().pipe(shareReplay({ bufferSize: 1, refCount: false }));

  /** Consulta de búsqueda de los documentos que A y B tienen en común: se abre en /search con el país A como ámbito */
  static sharedQuery(communityB: string): string {
    return `location.comm:${communityB}`;
  }

  private load(): Observable<RegionLinks> {
    const empty: RegionLinks = { communities: [], links: [] };
    return this.counts$.pipe(
      switchMap((withCounts) => {
        const loaded = withCounts.filter((entry) => entry.count > 0).sort((x, y) => x.iso2.localeCompare(y.iso2));
        const pairs = loaded.flatMap((first, index) => loaded.slice(index + 1).map((second) => [first, second]));
        return from(pairs).pipe(
          mergeMap(([first, second]) => this.count(first.uuid, RegionLinksService.sharedQuery(second.uuid)).pipe(
            map((count) => ({ a: first.iso2, b: second.iso2, count })),
          ), CONCURRENCY),
          toArray(),
          map((links) => ({
            communities: withCounts.map(({ iso2, uuid }) => ({ iso2, uuid })),
            links: links.filter((link) => link.count > 0),
          })),
        );
      }),
      catchError(() => of(empty)),
    );
  }

  /** Documentos de una comunidad, opcionalmente solo los que cumplen una consulta */
  private count(scope: string, query?: string): Observable<number> {
    const options = new PaginatedSearchOptions({
      configuration: 'publication',
      scope,
      query,
      dsoTypes: [DSpaceObjectType.ITEM],
      pagination: Object.assign(new PaginationComponentOptions(), { id: 'oscris-region-links', pageSize: 1, currentPage: 1 }),
    });
    return this.searchService.search(options).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => rd.hasSucceeded ? rd.payload.totalElements : 0),
      catchError(() => of(0)),
    );
  }
}
