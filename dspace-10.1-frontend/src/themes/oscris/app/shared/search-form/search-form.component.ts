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
   * En la búsqueda de documentos compartidos con otro país el buscador solo enseña lo que escribe el usuario (el filtro
   * va aparte, como etiqueta). Al buscar hay que volver a unir las dos cosas: si no, buscar un texto quitaría el filtro.
   */
  updateSearch(data: any): void {
    const shared = parseSharedQuery(this.router.parseUrl(this.router.url).queryParams.query);
    super.updateSearch(shared && 'query' in data ? { ...data, query: composeSharedQuery(shared.community, data.query) } : data);
  }
}
