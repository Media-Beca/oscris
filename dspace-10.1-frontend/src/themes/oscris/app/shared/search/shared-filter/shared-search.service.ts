import {
  inject,
  Injectable,
} from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import {
  combineLatest,
  Observable,
  of,
} from 'rxjs';
import {
  map,
  startWith,
} from 'rxjs/operators';

import {
  countryName,
  REGION_COUNTRIES,
} from '../../region-map/region-countries';
import { RegionLinksService } from '../../region-map/region-links.service';
import { parseSharedQuery } from './shared-query';

/** Búsqueda de documentos compartidos entre dos países, lista para mostrar */
export interface SharedSearch {
  /** UUID de la comunidad del otro país */
  community: string;
  /** Texto que el usuario ha escrito además del filtro */
  rest: string;
  /** Nombre del otro país, en el idioma de la interfaz */
  withName: string;
  /** Nombre del país en el que se busca (el ámbito), si es un país de la región */
  scopeName: string | null;
}

/**
 * Traduce la consulta `location.comm:<comunidad>` (la que abre el mapa al pulsar la línea entre dos países) a algo que se
 * pueda leer: los nombres de los dos países. Si la comunidad no es la de un país de la región devuelve null y la
 * consulta se muestra tal cual.
 */
@Injectable({ providedIn: 'root' })
export class OscrisSharedSearchService {

  private readonly regionLinks = inject(RegionLinksService);
  private readonly translate = inject(TranslateService);

  private readonly language$ = this.translate.onLangChange.pipe(
    map((event) => event.lang),
    startWith(this.translate.getCurrentLang()),
  );

  describe(query: string | null | undefined, scope: string | null | undefined): Observable<SharedSearch | null> {
    const parsed = parseSharedQuery(query);
    if (!parsed) {
      return of(null);
    }
    return combineLatest([this.regionLinks.countries$, this.language$]).pipe(
      map(([countries, language]) => {
        const nameOf = (community: string): string | null => {
          const iso2 = countries.find((entry) => entry.uuid === community)?.iso2;
          const country = REGION_COUNTRIES.find((item) => item.iso2 === iso2);
          return country ? countryName(country, language) : null;
        };
        const withName = nameOf(parsed.community);
        if (!withName) {
          return null;
        }
        return {
          ...parsed,
          withName,
          // Buscar dentro del mismo país con el que se comparte no tiene sentido: no se nombra
          scopeName: scope && scope !== parsed.community ? nameOf(scope) : null,
        };
      }),
    );
  }
}
