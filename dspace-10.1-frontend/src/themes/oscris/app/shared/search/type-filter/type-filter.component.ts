import {
  Component,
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
import { TranslateModule } from '@ngx-translate/core';
import {
  combineLatest,
  forkJoin,
  Observable,
  of,
} from 'rxjs';
import {
  catchError,
  debounceTime,
  map,
  switchMap,
} from 'rxjs/operators';

import { SEARCH_CONFIG_SERVICE } from '../../../../../../app/my-dspace-page/my-dspace-configuration.service';
import { SearchService } from '../../../../../../app/shared/search/search.service';

/** Tipos que se pueden ver dentro de un país; el primero es el que se ve al entrar */
const TYPES = ['publication', 'person', 'orgunit'] as const;

export interface TypeOption {
  configuration: string;
  count: number;
}

/**
 * Filtro "Tipo de ítem" de la página de un país: al entrar se ven los documentos, y aquí se pasa a investigadores o a
 * instituciones. Cada tipo es una configuración de búsqueda, así que al cambiar los demás filtros son los de ese tipo.
 */
@Component({
  selector: 'ds-oscris-type-filter',
  templateUrl: './type-filter.component.html',
  styleUrls: ['./type-filter.component.scss'],
  imports: [
    TranslateModule,
  ],
})
export class OscrisTypeFilterComponent implements OnChanges {

  @Input() configuration: string;
  @Input() scope: string;

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly searchService = inject(SearchService);
  private readonly searchConfigService = inject(SEARCH_CONFIG_SERVICE);

  /** Solo en las páginas de comunidad (los países) */
  readonly onCommunityPage = this.router.url.startsWith('/communities/');

  readonly collapsed = signal(false);
  private readonly currentScope = signal<string | null>(null);
  private query = '';

  readonly options = toSignal(this.counts$(), { initialValue: null as TypeOption[] | null });

  get applies(): boolean {
    return this.onCommunityPage && (TYPES as readonly string[]).includes(this.configuration);
  }

  /** Con resultados, más el que se está viendo */
  get visibleOptions(): TypeOption[] {
    return (this.options() ?? []).filter((option) => option.count > 0 || option.configuration === this.configuration);
  }

  ngOnChanges(): void {
    this.currentScope.set(this.scope || null);
  }

  /** Los filtros aplicados son propios de cada tipo, así que al cambiar solo se conserva el texto buscado */
  select(configuration: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { 'configuration': configuration, 'query': this.query || null, 'spc.page': 1 },
    });
  }

  private counts$(): Observable<TypeOption[] | null> {
    if (!this.onCommunityPage) {
      return of(null);
    }
    return combineLatest([
      toObservable(this.currentScope),
      this.searchConfigService.getCurrentQuery('') as Observable<string>,
    ]).pipe(
      debounceTime(50),
      switchMap(([scope, query]) => {
        this.query = query;
        return scope ? forkJoin(TYPES.map((type) => this.count(type, query, scope))) : of(null);
      }),
    );
  }

  private count(configuration: string, query: string, scope: string): Observable<TypeOption> {
    const options = new PaginatedSearchOptions({
      configuration,
      query,
      scope,
      dsoTypes: [DSpaceObjectType.ITEM],
      pagination: Object.assign(new PaginationComponentOptions(), { id: 'oscris-type-filter', pageSize: 1, currentPage: 1 }),
    });
    return this.searchService.search(options).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => ({ configuration, count: rd.hasSucceeded ? rd.payload.totalElements : 0 })),
      catchError(() => of({ configuration, count: 0 })),
    );
  }
}
