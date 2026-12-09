import { AsyncPipe } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { OscrisCountUpComponent } from '../count-up/count-up.component';
import { OscrisStatsService } from '../oscris-stats.service';
import { RegionLinksService } from '../region-map/region-links.service';

interface KpiCard {
  /** Clave i18n del título y del subtítulo (oscris.kpi.<id>.title / .subtitle) */
  id: string;
  /** Ruta a la que lleva la tarjeta y sus parámetros */
  link: string;
  queryParams?: Record<string, string>;
  icon: string;
  /** Color de entidad (--oscris-color-<color>): documents | institutions | researchers | groups */
  color: string;
  count$: Observable<number | null>;
}

/**
 * Fila de tarjetas KPI de la home (Documents, Institutions, Researchers, Theses, Countries).
 * Los totales salen del índice de discovery; cada tarjeta enlaza a la búsqueda de su entidad. Países cuenta las
 * comunidades de país que ya tienen documentos (los países cargados) y lleva al listado de comunidades. Tesis cuenta
 * los documentos cargados con dc.type "Thesis".
 */
@Component({
  selector: 'ds-oscris-kpi-cards',
  templateUrl: './kpi-cards.component.html',
  styleUrls: ['./kpi-cards.component.scss'],
  imports: [
    AsyncPipe,
    OscrisCountUpComponent,
    RouterLink,
    TranslateModule,
  ],
})
export class OscrisKpiCardsComponent {

  readonly cards: KpiCard[];

  constructor(
    protected stats: OscrisStatsService,
    protected regionLinks: RegionLinksService,
  ) {
    const searches = [
      { id: 'documents', configuration: 'publication', icon: 'fa-file-lines', color: 'documents' },
      { id: 'institutions', configuration: 'orgunit', icon: 'fa-building-columns', color: 'institutions' },
      { id: 'researchers', configuration: 'person', icon: 'fa-users', color: 'researchers' },
      // El diseño original usa el mismo azul para Instituciones y Tesis
      { id: 'theses', configuration: 'publication', icon: 'fa-graduation-cap', color: 'institutions' },
    ].map((card): KpiCard => ({
      id: card.id,
      link: '/search',
      queryParams: card.id === 'theses'
        ? { configuration: card.configuration, query: 'dc.type:Thesis' }
        : { configuration: card.configuration },
      icon: card.icon,
      color: card.color,
      count$: card.id === 'theses'
        ? this.stats.countQuery(card.configuration, 'dc.type:Thesis')
        : this.stats.count(card.configuration),
    }));
    const [documents, ...others] = searches;
    this.cards = [
      documents,
      {
        id: 'countries',
        link: '/community-list',
        icon: 'fa-earth-americas',
        color: 'groups',
        count$: this.regionLinks.counts$.pipe(map((countries) => countries.filter((country) => country.count > 0).length)),
      },
      ...others,
    ];
  }
}
