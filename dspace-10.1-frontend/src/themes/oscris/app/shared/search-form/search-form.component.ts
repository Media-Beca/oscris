import { AsyncPipe } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbTooltip } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';

import { SearchFormComponent as BaseComponent } from '../../../../../app/shared/search-form/search-form.component';
import { BrowserOnlyPipe } from '../../../../../app/shared/utils/browser-only.pipe';
import {
  composeSharedQuery,
  parseSharedQuery,
} from '../search/shared-filter/shared-query';
import {
  composeAreaQuery,
  parseAreaQuery,
} from '../subject-areas/subject-areas';

@Component({
  selector: 'ds-themed-search-form',
  // styleUrls: ['./search-form.component.scss'],
  styleUrls: ['../../../../../app/shared/search-form/search-form.component.scss'],
  // templateUrl: './search-form.component.html',
  templateUrl: '../../../../../app/shared/search-form/search-form.component.html',
  imports: [
    AsyncPipe,
    BrowserOnlyPipe,
    FormsModule,
    NgbTooltip,
    TranslateModule,
  ],
})
export class SearchFormComponent extends BaseComponent {

  /**
   * Sin el botón "Países" (selector de ámbito) a la izquierda del buscador: no aporta, el país se filtra en la columna de
   * filtros. Se ignora lo que pida la página; el ámbito (scope) se sigue respetando al buscar dentro de un país o colección.
   */
  ngOnChanges(): void {
    this.showScopeSelector = false;
    super.ngOnChanges();
  }

  /**
   * En las áreas temáticas del encabezado y en la búsqueda de documentos compartidos con otro país el buscador solo enseña lo que escribe el usuario (el filtro
   * va aparte, como etiqueta). Al buscar hay que volver a unir las dos cosas: si no, buscar un texto quitaría el filtro.
   */
  updateSearch(data: any): void {
    const current = this.router.parseUrl(this.router.url).queryParams.query;
    const shared = parseSharedQuery(current);
    const area = parseAreaQuery(current);
    let query: string | null = null;
    if (shared) {
      query = composeSharedQuery(shared.community, data.query);
    } else if (area) {
      query = composeAreaQuery(area.area, data.query);
    }
    super.updateSearch(query !== null && 'query' in data ? { ...data, query } : data);
  }
}
