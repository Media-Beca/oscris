import {
  inject,
  Injectable,
} from '@angular/core';
import { PaginationComponentOptions } from '@dspace/core/pagination/pagination-component-options.model';
import { getDSORoute } from '@dspace/core/router/utils/dso-route.utils';
import { DSpaceObject } from '@dspace/core/shared/dspace-object.model';
import { getFirstCompletedRemoteData } from '@dspace/core/shared/operators';
import { PaginatedSearchOptions } from '@dspace/core/shared/search/models/paginated-search-options.model';
import { SearchResult } from '@dspace/core/shared/search/models/search-result.model';
import {
  catchError,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
} from 'rxjs';
import { SearchService } from 'src/app/shared/search/search.service';

/** Lo mínimo para buscar una institución: su nombre y, si se conoce, su ROR */
export interface OrgUnitRef {
  name: string;
  ror?: string | null;
}

/** Nombre comparable: sin acentos, signos ni mayúsculas */
export function comparableOrgName(name: string): string {
  return (name ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** El mismo nombre, o uno que empieza por el otro ("... Madre y Maestra - Campus Santo Domingo") */
export function sameOrgName(a: string, b: string): boolean {
  const x = comparableOrgName(a);
  const y = comparableOrgName(b);
  return !!x && !!y && (x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `));
}

/**
 * Busca la ficha (OrgUnit) de una institución en OSCRIS para enlazarla desde el perfil de un investigador.
 * Primero por ROR (organization.identifier.ror), que es inequívoco; si no hay ROR o no aparece, por nombre
 * (organization.legalName): vale el único con el nombre exacto o, si no lo hay, el único cuyo nombre empiece igual
 * (campus, siglas). Ante varios candidatos no enlaza, para no llevar a otra institución. Si la institución no está en OSCRIS
 * (no es del Caribe o no se ha cargado), emite null. Recuerda las respuestas durante la sesión.
 */
@Injectable({ providedIn: 'root' })
export class OscrisOrgUnitLookupService {

  private readonly searchService = inject(SearchService);
  private readonly cache = new Map<string, Observable<string | null>>();

  /** Ruta de la ficha de la institución en OSCRIS, o null si no está */
  route$(org: OrgUnitRef): Observable<string | null> {
    const key = `${org.ror ?? ''}|${comparableOrgName(org.name)}`;
    let result = this.cache.get(key);
    if (!result) {
      const byRor$ = org.ror ? this.search(`organization.identifier.ror:"${org.ror}"`) : of([] as DSpaceObject[]);
      result = byRor$.pipe(
        switchMap((found) => found.length === 1 ? of(found) : this.search(`organization.legalName:"${escapePhrase(org.name)}"`).pipe(
          map((candidates) => {
            const nameOf = (dso: DSpaceObject) => dso.firstMetadataValue('organization.legalName') ?? '';
            // Primero el nombre exacto; si no lo hay, los que empiezan igual (campus, siglas entre paréntesis)
            const exact = candidates.filter((dso) => comparableOrgName(nameOf(dso)) === comparableOrgName(org.name));
            return exact.length ? exact : candidates.filter((dso) => sameOrgName(nameOf(dso), org.name));
          }),
        )),
        map((found) => found.length === 1 ? getDSORoute(found[0]) : null),
        catchError(() => of(null)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.cache.set(key, result);
    }
    return result;
  }

  private search(query: string): Observable<DSpaceObject[]> {
    const options = new PaginatedSearchOptions({
      configuration: 'orgunit',
      query,
      pagination: Object.assign(new PaginationComponentOptions(), { id: 'oscris-orgunit-lookup', pageSize: 5, currentPage: 1 }),
    });
    return this.searchService.search(options).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => rd.hasSucceeded ? rd.payload.page.map((r: SearchResult<DSpaceObject>) => r.indexableObject) : []),
      catchError(() => of([] as DSpaceObject[])),
    );
  }
}

/** Las comillas y barras invertidas romperían la frase de la consulta */
function escapePhrase(value: string): string {
  return value.replace(/["\\]/g, ' ').trim();
}
