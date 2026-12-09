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
 * de DSpace. Muestra documentos, perfiles, tesis e instituciones de la comunidad.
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

  private readonly url = toSignal(this.router.events.pipe(
    filter((event) => event instanceof NavigationEnd),
    map((event: NavigationEnd) => event.urlAfterRedirects),
  ), { initialValue: this.router.url });

  private route: string;
  cards: BrowseCard[] = [];

  ngOnInit(): void {
    this.route = getCommunityPageRoute(this.id);
    const search = `${this.route}/search`;

    this.cards = [
      {
        id: 'documents',
        icon: 'fa-file-lines',
        link: search,
        queryParams: { configuration: 'publication' },
        count$: this.count('publication'),
      },
      {
        id: 'researchers',
        icon: 'fa-users',
        link: search,
        queryParams: { configuration: 'person' },
        count$: this.count('person'),
      },
      {
        id: 'theses',
        icon: 'fa-graduation-cap',
        link: search,
        queryParams: { configuration: 'publication', query: 'dc.type:Thesis' },
        count$: this.count('publication', 'dc.type:Thesis'),
      },
      {
        id: 'institutions',
        icon: 'fa-building-columns',
        link: search,
        queryParams: { configuration: 'orgunit' },
        count$: this.count('orgunit'),
      },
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
    if (card.link !== path) {
      return false;
    }
    const configuration = tree.queryParams['configuration'];
    const query = String(tree.queryParams['query'] ?? '');
    if (card.id === 'theses') {
      return configuration === 'publication' && query.includes('dc.type:Thesis');
    }
    if (card.id === 'researchers') {
      return configuration === 'person';
    }
    if (card.id === 'institutions') {
      return configuration === 'orgunit';
    }
    return configuration === 'publication' && !query.includes('dc.type:Thesis');
  }

  private count(configuration: string, query?: string): Observable<number | null> {
    const options = new PaginatedSearchOptions({
      configuration,
      query,
      scope: this.id,
      dsoTypes: [DSpaceObjectType.ITEM],
      pagination: this.onePage(),
    });
    return this.total(this.searchService.search(options), (payload: any) => payload.totalElements);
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
