import { AsyncPipe } from '@angular/common';
import {
  Component,
  OnInit,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { FilterType } from '@dspace/core/shared/search/models/filter-type.model';
import { TranslateModule } from '@ngx-translate/core';
import { NgxSkeletonLoaderModule } from 'ngx-skeleton-loader';
import { map } from 'rxjs/operators';

import { SEARCH_CONFIG_SERVICE } from '../../../../../../app/my-dspace-page/my-dspace-configuration.service';
import { SearchConfigurationService } from '../../../../../../app/shared/search/search-configuration.service';
import { SearchFilterComponent } from '../../../../../../app/shared/search/search-filters/search-filter/search-filter.component';
import { SearchFiltersComponent as BaseComponent } from '../../../../../../app/shared/search/search-filters/search-filters.component';
import { OscrisCountryFilterComponent } from '../country-filter/country-filter.component';
import { OscrisTypeFilterComponent } from '../type-filter/type-filter.component';

@Component({
  selector: 'ds-themed-search-filters',
  // styleUrls: ['./search-filters.component.scss'],
  styleUrls: ['../../../../../../app/shared/search/search-filters/search-filters.component.scss'],
  templateUrl: './search-filters.component.html',
  providers: [
    {
      provide: SEARCH_CONFIG_SERVICE,
      useClass: SearchConfigurationService,
    },
  ],
  imports: [
    AsyncPipe,
    NgxSkeletonLoaderModule,
    OscrisCountryFilterComponent,
    OscrisTypeFilterComponent,
    RouterLink,
    SearchFilterComponent,
    TranslateModule,
  ],
})
export class SearchFiltersComponent extends BaseComponent implements OnInit {

  /** Los filtros de fecha van antes que el de país */
  readonly dateType = FilterType.range;

  override ngOnInit(): void {
    super.ngOnInit();
    // En la página de búsqueda, "Restablecer filtros" también quita el país elegido
    if (this.router.url.split('?')[0] === '/search') {
      this.clearParams = this.clearParams.pipe(map((params: object) => ({ ...params, 'scope': null, 'spc.page': 1 })));
    }
  }
}
