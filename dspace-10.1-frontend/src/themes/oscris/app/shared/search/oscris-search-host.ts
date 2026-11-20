import { SortOptions } from '@dspace/core/cache/models/sort-options.model';
import { ViewMode } from '@dspace/core/shared/view-mode.model';
import { Observable } from 'rxjs';

import { SearchConfigurationService } from '../../../../../app/shared/search/search-configuration.service';

/**
 * Datos de la búsqueda que necesitan sus componentes hijos (p. ej. el botón de lista/mosaico y el selector de orden, que
 * se dibujan junto a los resultados y no en el panel de filtros). Los hijos no pueden leer el componente de búsqueda
 * directamente; este token lo proporciona SearchComponent y es opcional: sin búsqueda alrededor, los hijos no muestran
 * estos controles.
 */
export abstract class OscrisSearchHost {
  abstract showViewModes: boolean;
  abstract inPlaceSearch: boolean;
  abstract viewModeList: ViewMode[];
  abstract sortOptionsList$: Observable<SortOptions[]>;
  abstract currentSortOptions$: Observable<SortOptions>;
  abstract searchConfigService: SearchConfigurationService;
}
