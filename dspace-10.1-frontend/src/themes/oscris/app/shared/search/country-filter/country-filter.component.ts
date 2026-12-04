import {
  Component,
  computed,
  inject,
  Input,
  OnChanges,
  signal,
} from '@angular/core';
import {
  toObservable,
  toSignal,
} from '@angular/core/rxjs-interop';
import {
  ActivatedRoute,
  Router,
} from '@angular/router';
import { PaginationComponentOptions } from '@dspace/core/pagination/pagination-component-options.model';
import { DSpaceObjectType } from '@dspace/core/shared/dspace-object-type.model';
import { getFirstCompletedRemoteData } from '@dspace/core/shared/operators';
import { PaginatedSearchOptions } from '@dspace/core/shared/search/models/paginated-search-options.model';
import { SearchFilter } from '@dspace/core/shared/search/models/search-filter.model';
import {
  TranslateModule,
  TranslateService,
} from '@ngx-translate/core';
import {
  combineLatest,
  from,
  Observable,
  of,
} from 'rxjs';
import {
  catchError,
  debounceTime,
  map,
  mergeMap,
  switchMap,
  toArray,
} from 'rxjs/operators';

import { SEARCH_CONFIG_SERVICE } from '../../../../../../app/my-dspace-page/my-dspace-configuration.service';
import { SearchService } from '../../../../../../app/shared/search/search.service';
import {
  countryName,
  REGION_COUNTRIES,
} from '../../region-map/region-countries';
import {
  CountryCommunity,
  RegionLinksService,
} from '../../region-map/region-links.service';

/** Países que se ven antes de pulsar "Mostrar más", como en los demás filtros */
const VISIBLE = 5;
/** Consultas de recuento que se lanzan a la vez */
const CONCURRENCY = 6;
/** Búsquedas en las que tiene sentido filtrar por país */
const CONFIGURATIONS = ['default', 'publication', 'person', 'orgunit', 'project'];

export interface CountryOption {
  uuid: string;
  name: string;
  count: number;
}

/**
 * Filtro "País" de la búsqueda. El país no es un metadato: cada uno es una comunidad, así que filtrar por país es
 * buscar dentro de su comunidad (el parámetro `scope`, el mismo del selector que hay junto a la caja de búsqueda). Por
 * eso se elige un país cada vez. Los recuentos respetan el texto buscado y los demás filtros aplicados.
 */
@Component({
  selector: 'ds-oscris-country-filter',
  templateUrl: './country-filter.component.html',
  styleUrls: ['./country-filter.component.scss'],
  imports: [
    TranslateModule,
  ],
})
export class OscrisCountryFilterComponent implements OnChanges {

  @Input() configuration: string;
  @Input() scope: string;

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly searchService = inject(SearchService);
  private readonly searchConfigService = inject(SEARCH_CONFIG_SERVICE);
  private readonly regionLinks = inject(RegionLinksService);
  private readonly translate = inject(TranslateService);

  /** Solo en la página de búsqueda: en la de una comunidad o colección el ámbito lo fija la propia página */
  readonly onSearchPage = this.router.url.split('?')[0] === '/search';

  readonly collapsed = signal(false);
  readonly expanded = signal(false);
  readonly selected = signal<string | null>(null);
  private readonly currentConfiguration = signal<string | null>(null);

  private readonly language = toSignal(this.translate.onLangChange.pipe(map((event) => event.lang)),
    { initialValue: this.translate.getCurrentLang() });

  private readonly counts = toSignal(this.counts$(), { initialValue: null });

  /** Países con resultados (más el elegido), de más a menos; null mientras se cuentan por primera vez */
  readonly options = computed<CountryOption[] | null>(() => {
    const counts = this.counts();
    const language = this.language();
    const selected = this.selected();
    return counts && counts
      .filter((entry) => entry.count > 0 || entry.uuid === selected)
      .map((entry) => ({
        uuid: entry.uuid,
        name: countryName(REGION_COUNTRIES.find((country) => country.iso2 === entry.iso2), language),
        count: entry.count,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, language));
  });

  readonly visibleOptions = computed(() => {
    const options = this.options() ?? [];
    if (this.expanded()) {
      return options;
    }
    // El país elegido se ve siempre, aunque no esté entre los primeros
    return options.filter((option, index) => index < VISIBLE || option.uuid === this.selected());
  });

  readonly hasMore = computed(() => (this.options()?.length ?? 0) > VISIBLE);

  get applies(): boolean {
    return this.onSearchPage && CONFIGURATIONS.includes(this.configuration || 'default');
  }

  ngOnChanges(): void {
    this.selected.set(this.scope || null);
    // En /search sin parámetros DSpace no indica ninguna configuración: es la búsqueda general
    this.currentConfiguration.set(this.configuration || 'default');
  }

  /** Elige el país, o lo quita si ya estaba elegido */
  toggle(uuid: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { 'scope': this.selected() === uuid ? null : uuid, 'spc.page': 1 },
      queryParamsHandling: 'merge',
    });
  }

  private counts$(): Observable<(CountryCommunity & { count: number })[]> {
    if (!this.onSearchPage) {
      return of([]);
    }
    return combineLatest([
      toObservable(this.currentConfiguration),
      this.searchConfigService.getCurrentQuery('') as Observable<string>,
      this.searchConfigService.getCurrentFilters() as Observable<SearchFilter[]>,
      this.regionLinks.countries$,
    ]).pipe(
      debounceTime(50),
      switchMap(([configuration, query, filters, countries]) => {
        if (!CONFIGURATIONS.includes(configuration)) {
          return of([]);
        }
        return from(countries).pipe(
          mergeMap((country) => this.count(configuration, query, filters, country.uuid).pipe(
            map((count) => ({ ...country, count })),
          ), CONCURRENCY),
          toArray(),
        );
      }),
    );
  }

  private count(configuration: string, query: string, filters: SearchFilter[], scope: string): Observable<number> {
    const options = new PaginatedSearchOptions({
      configuration,
      query,
      filters,
      scope,
      dsoTypes: [DSpaceObjectType.ITEM],
      pagination: Object.assign(new PaginationComponentOptions(), { id: 'oscris-country-filter', pageSize: 1, currentPage: 1 }),
    });
    return this.searchService.search(options).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => rd.hasSucceeded ? rd.payload.totalElements : 0),
      catchError(() => of(0)),
    );
  }
}
