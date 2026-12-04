import { AsyncPipe } from '@angular/common';
import {
  Component,
  inject,
  Input,
  OnInit,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Params,
  Router,
  RouterLink,
} from '@angular/router';
import { BrowseService } from '@dspace/core/browse/browse.service';
import { BrowseEntrySearchOptions } from '@dspace/core/browse/browse-entry-search-options.model';
import {
  SortDirection,
  SortOptions,
} from '@dspace/core/cache/models/sort-options.model';
import { CollectionDataService } from '@dspace/core/data/collection-data.service';
import { RemoteData } from '@dspace/core/data/remote-data';
import { PaginationComponentOptions } from '@dspace/core/pagination/pagination-component-options.model';
import { getCommunityPageRoute } from '@dspace/core/router/utils/dso-route.utils';
import { DSpaceObjectType } from '@dspace/core/shared/dspace-object-type.model';
import { getFirstCompletedRemoteData } from '@dspace/core/shared/operators';
import { PaginatedSearchOptions } from '@dspace/core/shared/search/models/paginated-search-options.model';
import { TranslateModule } from '@ngx-translate/core';
import {
  Observable,
  of,
} from 'rxjs';
import {
  catchError,
  filter,
  map,
  shareReplay,
} from 'rxjs/operators';

import { SearchService } from '../../../../../app/shared/search/search.service';
import { OscrisCountUpComponent } from '../count-up/count-up.component';
import { OscrisSearchExportComponent } from '../search/search-export/search-export.component';
import { OscrisPageExportService } from '../search/search-header/page-export.service';

export interface BrowseCard {
  id: string;
  icon: string;
  link: string;
  queryParams: Params | null;
  count$: Observable<number | null>;
}

/**
 * Sección "Examinar" de la página de un país: tarjetas de una línea con su cifra, en lugar de las pestañas
 * de DSpace. "Fecha" y "Título" abren los documentos ordenados así (las listas de DSpace mezclan investigadores).
 */
@Component({
  selector: 'ds-oscris-community-browse',
  templateUrl: './community-browse.component.html',
  styleUrls: ['./community-browse.component.scss'],
  imports: [
    AsyncPipe,
    OscrisCountUpComponent,
    OscrisSearchExportComponent,
    RouterLink,
    TranslateModule,
  ],
})
export class OscrisCommunityBrowseComponent implements OnInit {

  /** UUID de la comunidad */
  @Input() id: string;

  readonly pageExport = inject(OscrisPageExportService);
  private readonly router = inject(Router);
  private readonly searchService = inject(SearchService);
  private readonly browseService = inject(BrowseService);
  private readonly collections = inject(CollectionDataService);

  private readonly url = toSignal(this.router.events.pipe(
    filter((event) => event instanceof NavigationEnd),
    map((event: NavigationEnd) => event.urlAfterRedirects),
  ), { initialValue: this.router.url });

  private route: string;
  cards: BrowseCard[] = [];

  ngOnInit(): void {
    this.route = getCommunityPageRoute(this.id);
    const documents$ = this.documents().pipe(shareReplay({ bufferSize: 1, refCount: false }));
    const search = `${this.route}/search`;
    const sorted = (field: string, direction: string) => ({ 'configuration': 'publication', 'spc.sf': field, 'spc.sd': direction });

    this.cards = [
      { id: 'search', icon: 'fa-magnifying-glass', link: search, queryParams: { configuration: 'publication' }, count$: documents$ },
      { id: 'collections', icon: 'fa-folder-open', link: `${this.route}/subcoms-cols`, queryParams: null, count$: this.collectionCount() },
      { id: 'date', icon: 'fa-calendar-days', link: search, queryParams: sorted('dc.date.issued', 'DESC'), count$: documents$ },
      { id: 'author', icon: 'fa-users', link: `${this.route}/browse/author`, queryParams: null, count$: this.values('author') },
      { id: 'title', icon: 'fa-font', link: search, queryParams: sorted('dc.title', 'ASC'), count$: documents$ },
      { id: 'subject', icon: 'fa-tags', link: `${this.route}/browse/subject`, queryParams: null, count$: this.values('subject') },
    ];

    // Al entrar en la comunidad sin más se va a sus documentos (lo hacían las pestañas de DSpace)
    if (this.router.url.split('?')[0] === this.route) {
      void this.router.navigate([search], { queryParams: { configuration: 'publication' }, replaceUrl: true });
    }
  }

  /** Tarjeta de lo que se está viendo */
  isCurrent(card: BrowseCard): boolean {
    const tree = this.router.parseUrl(this.url());
    const path = this.url().split('?')[0];
    if (card.link !== path && !(card.id === 'search' && path === this.route)) {
      return false;
    }
    // Las tres que abren la búsqueda se distinguen por el orden elegido
    const sort = tree.queryParams['spc.sf'];
    if (card.id === 'date') {
      return sort === 'dc.date.issued';
    }
    if (card.id === 'title') {
      return sort === 'dc.title';
    }
    return card.id !== 'search' || (sort !== 'dc.date.issued' && sort !== 'dc.title');
  }

  private documents(): Observable<number | null> {
    const options = new PaginatedSearchOptions({
      configuration: 'publication',
      scope: this.id,
      dsoTypes: [DSpaceObjectType.ITEM],
      pagination: this.onePage(),
    });
    return this.total(this.searchService.search(options), (payload: any) => payload.totalElements);
  }

  private collectionCount(): Observable<number | null> {
    return this.total(this.collections.findByParent(this.id, { currentPage: 1, elementsPerPage: 1 }),
      (payload: any) => payload.totalElements);
  }

  /** Cuántos autores o materias distintos hay en la comunidad */
  private values(index: string): Observable<number | null> {
    const options = new BrowseEntrySearchOptions(index, this.onePage(), new SortOptions('default', SortDirection.ASC),
      undefined, this.id);
    return this.total(this.browseService.getBrowseEntriesFor(options), (payload: any) => payload.totalElements);
  }

  private onePage(): PaginationComponentOptions {
    return Object.assign(new PaginationComponentOptions(), { id: 'oscris-community-browse', pageSize: 1, currentPage: 1 });
  }

  private total(request$: Observable<RemoteData<any>>, read: (payload: any) => number): Observable<number | null> {
    return request$.pipe(
      getFirstCompletedRemoteData(),
      map((rd) => rd.hasSucceeded ? read(rd.payload) : null),
      catchError(() => of(null)),
    );
  }
}
