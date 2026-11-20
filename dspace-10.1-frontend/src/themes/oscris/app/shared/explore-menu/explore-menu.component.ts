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

  readonly links: { labelKey: string, route: string, configuration?: string, icon: string }[] = [
    { labelKey: 'oscris.explore.documents', route: '/search', configuration: 'publication', icon: 'fa-file-lines' },
    { labelKey: 'oscris.explore.researchers', route: '/search', configuration: 'person', icon: 'fa-users' },
    { labelKey: 'oscris.explore.projects', route: '/search', configuration: 'project', icon: 'fa-diagram-project' },
    { labelKey: 'oscris.explore.institutions', route: '/search', configuration: 'orgunit', icon: 'fa-building-columns' },
    { labelKey: 'oscris.explore.communities', route: '/community-list', icon: 'fa-sitemap' },
  ];

  queryParams(link: { configuration?: string }) {
    return link.configuration ? { configuration: link.configuration } : null;
  }
}
