import {
  Component,
  inject,
  Input,
} from '@angular/core';
import {
  SortDirection,
  SortOptions,
} from '@dspace/core/cache/models/sort-options.model';
import { PaginationService } from '@dspace/core/pagination/pagination.service';
import { TranslateModule } from '@ngx-translate/core';

import { OscrisSearchHost } from '../oscris-search-host';

/**
 * Selector de "Ordenar por" de los resultados, pequeño y en la línea "Mostrando 1 - 10 de N". Hace lo mismo que el del
 * panel de filtros de DSpace (SearchSettingsComponent.reloadOrder): cambia el orden en la URL y vuelve a la página 1.
 */
@Component({
  selector: 'ds-oscris-sort-select',
  templateUrl: './sort-select.component.html',
  imports: [
    TranslateModule,
  ],
})
export class OscrisSortSelectComponent {

  private readonly paginationService = inject(PaginationService);

  private readonly searchHost = inject(OscrisSearchHost, { optional: true });

  @Input() sortOptionsList: SortOptions[];

  @Input() currentSortOption: SortOptions;

  isSelected(option: SortOptions): boolean {
    return option.field === this.currentSortOption?.field && option.direction === this.currentSortOption?.direction;
  }

  reloadOrder(event: Event): void {
    const [sortField, sortDirection] = (event.target as HTMLSelectElement).value.split(',');
    this.paginationService.updateRoute(this.searchHost.searchConfigService.paginationID, {
      sortField,
      sortDirection: sortDirection as SortDirection,
      page: 1,
    });
  }
}
