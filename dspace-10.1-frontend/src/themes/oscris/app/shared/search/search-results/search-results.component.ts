import { AsyncPipe } from '@angular/common';
import {
  Component,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { NgxSkeletonLoaderModule } from 'ngx-skeleton-loader';

import {
  fadeIn,
  fadeInOut,
} from '../../../../../../app/shared/animations/fade';
import { ErrorComponent } from '../../../../../../app/shared/error/error.component';
import { ObjectCollectionComponent } from '../../../../../../app/shared/object-collection/object-collection.component';
import { RSSComponent } from '../../../../../../app/shared/rss-feed/rss.component';
import { SearchResultsComponent as BaseComponent } from '../../../../../../app/shared/search/search-results/search-results.component';
import { SearchResultsSkeletonComponent } from '../../../../../../app/shared/search/search-results/search-results-skeleton/search-results-skeleton.component';
import { ViewModeSwitchComponent } from '../../../../../../app/shared/view-mode-switch/view-mode-switch.component';
import { OscrisSearchHost } from '../oscris-search-host';
import { OscrisSearchHeaderComponent } from '../search-header/search-header.component';
import { OscrisSortSelectComponent } from '../sort-select/sort-select.component';

@Component({
  selector: 'ds-themed-search-results',
  templateUrl: './search-results.component.html',
  styleUrls: ['../../../../../../app/shared/search/search-results/search-results.component.scss'],
  animations: [
    fadeIn,
    fadeInOut,
  ],
  imports: [
    AsyncPipe,
    ErrorComponent,
    NgxSkeletonLoaderModule,
    ObjectCollectionComponent,
    OscrisSearchHeaderComponent,
    OscrisSortSelectComponent,
    RouterLink,
    RSSComponent,
    SearchResultsSkeletonComponent,
    TranslateModule,
    ViewModeSwitchComponent,
  ],
})
export class SearchResultsComponent extends BaseComponent {

  /** La búsqueda que contiene estos resultados, si la hay (ver OscrisSearchHost) */
  protected readonly searchHost = inject(OscrisSearchHost, { optional: true });

  /** El botón de lista/mosaico se dibuja aquí, junto al de RSS, cuando la búsqueda permite cambiar de vista */
  get showViewSwitch(): boolean {
    return !!this.searchHost && this.searchHost.inPlaceSearch && this.searchHost.showViewModes;
  }

  /** El selector de orden se dibuja aquí, junto a las demás herramientas, y no en el panel de filtros */
  get showSort(): boolean {
    return !!this.searchHost && this.searchHost.inPlaceSearch;
  }
}
