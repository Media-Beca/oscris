import {
  Component,
  inject,
  Input,
} from '@angular/core';
import {
  ActivatedRoute,
  Router,
} from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

import { SharedSearch } from './shared-search.service';

/**
 * Etiqueta «Compartidos con: Haití ×» de la búsqueda de documentos compartidos. Sustituye al código de la comunidad que
 * antes se veía en el buscador. Al pulsarla se quita el filtro y se conserva lo que el usuario haya escrito.
 */
@Component({
  selector: 'ds-oscris-shared-filter',
  templateUrl: './shared-filter.component.html',
  imports: [
    TranslateModule,
  ],
})
export class OscrisSharedFilterComponent {

  @Input() shared: SharedSearch;

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  remove(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { 'query': this.shared.rest || null, 'spc.page': 1 },
      queryParamsHandling: 'merge',
    });
  }
}
