import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';

/**
 * Entrada de menú "Explore" del diseño OSCRIS: agrupa los accesos por tipo de entidad.
 * Cada acceso es una búsqueda con la configuración de discovery de esa entidad (ya definida en el backend).
 */
@Component({
  selector: 'ds-oscris-explore-menu',
  templateUrl: './explore-menu.component.html',
  styleUrls: ['./explore-menu.component.scss'],
  imports: [
    NgbDropdownModule,
    RouterLink,
    TranslateModule,
  ],
})
export class OscrisExploreMenuComponent {

  readonly links: { labelKey: string, route: string, configuration?: string, query?: string, icon: string }[] = [
    { labelKey: 'oscris.explore.documents', route: '/search', configuration: 'publication', icon: 'fa-file-lines' },
    { labelKey: 'oscris.explore.researchers', route: '/search', configuration: 'person', icon: 'fa-users' },
    { labelKey: 'oscris.explore.theses', route: '/search', configuration: 'publication', query: 'dc.type:Thesis', icon: 'fa-graduation-cap' },
    { labelKey: 'oscris.explore.institutions', route: '/search', configuration: 'orgunit', icon: 'fa-building-columns' },
    { labelKey: 'oscris.explore.communities', route: '/community-list', icon: 'fa-sitemap' },
    { labelKey: 'oscris.explore.countries', route: '/community-list', icon: 'fa-earth-americas' },
  ];

  queryParams(link: { configuration?: string, query?: string }) {
    if (!link.configuration) {
      return null;
    }
    return link.query
      ? { configuration: link.configuration, query: link.query }
      : { configuration: link.configuration };
  }
}
