import {
  Component,
  inject,
  Input,
  OnChanges,
  OnDestroy,
} from '@angular/core';
import { PaginatedSearchOptions } from '@dspace/core/shared/search/models/paginated-search-options.model';
import { TranslateModule } from '@ngx-translate/core';

import { AreaQuery } from '../../subject-areas/subject-areas';
import { OscrisSearchExportComponent } from '../search-export/search-export.component';
import { SharedSearch } from '../shared-filter/shared-search.service';
import { OscrisPageExportService } from './page-export.service';

/**
 * Cabecera de las páginas de búsqueda: título, subtítulo y botón de exportación. Se dibuja encima de todo el contenido
 * (filtros, buscador y resultados), a todo el ancho, y no dentro de la columna de resultados.
 */
@Component({
  selector: 'ds-oscris-search-header',
  templateUrl: './search-header.component.html',
  imports: [
    OscrisSearchExportComponent,
    TranslateModule,
  ],
})
export class OscrisSearchHeaderComponent implements OnChanges, OnDestroy {

  /** Configuración de búsqueda (publication, person, orgunit...): decide el título y el subtítulo */
  @Input() configuration: string;

  @Input() searchConfig: PaginatedSearchOptions;

  /** Búsqueda de los documentos compartidos entre dos países: el título nombra a los dos */
  @Input() shared: SharedSearch | null = null;

  /** Área temática del encabezado: da el título a la búsqueda */
  @Input() area: AreaQuery | null = null;

  /** Nombre de la entidad desde la que se generó la búsqueda (p. ej. una institución): sustituye al título genérico */
  @Input() entityTitle: string | null = null;

  /** Total de resultados, para el aviso del límite de exportación */
  @Input() total: number;

  @Input() showCsvExport = false;

  /** Si es falso solo se dibujan los botones (búsquedas incrustadas que no llevan título) */
  @Input() showTitle = true;

  /** En la página de un país no se dibuja nada: ella ya dice dónde se está y coloca el botón de exportar */
  @Input() titleHidden = false;

  private readonly pageExport = inject(OscrisPageExportService);

  /** Entidades con subtítulo explicativo bajo el título (oscris.search.<configuración>.subtitle) */
  private readonly subtitled = ['publication', 'person', 'project', 'orgunit'];

  ngOnChanges(): void {
    if (this.titleHidden) {
      this.pageExport.current.set({
        searchConfig: this.searchConfig,
        total: this.total,
        showCsv: this.showCsvExport,
        citations: this.showCitations,
      });
    }
  }

  ngOnDestroy(): void {
    if (this.titleHidden) {
      this.pageExport.current.set(null);
    }
  }

  /** Título de la búsqueda de documentos compartidos (null en cualquier otra búsqueda) */
  get sharedTitleKey(): string | null {
    if (!this.shared || this.configuration !== 'publication') {
      return null;
    }
    return this.shared.scopeName ? 'oscris.search.shared.title' : 'oscris.search.shared.title-with';
  }

  get subtitleKey(): string | null {
    if (this.sharedTitleKey) {
      return 'oscris.search.shared.subtitle';
    }
    return this.subtitled.includes(this.configuration) ? `oscris.search.${this.configuration}.subtitle` : null;
  }

  /** RIS y BibTeX solo se ofrecen en la búsqueda de documentos */
  get showCitations(): boolean {
    return this.showTitle && this.configuration === 'publication';
  }
}
