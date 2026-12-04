import {
  Injectable,
  signal,
} from '@angular/core';
import { PaginatedSearchOptions } from '@dspace/core/shared/search/models/paginated-search-options.model';

export interface PageExport {
  searchConfig: PaginatedSearchOptions;
  total: number;
  showCsv: boolean;
  citations: boolean;
}

/**
 * En la página de un país el botón "Exportar" va encima de las tarjetas de "Examinar", fuera de la búsqueda: la cabecera
 * de búsqueda deja aquí lo que se puede exportar y la sección "Examinar" dibuja el botón.
 */
@Injectable({ providedIn: 'root' })
export class OscrisPageExportService {

  readonly current = signal<PageExport | null>(null);
}
