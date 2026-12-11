import { AsyncPipe } from '@angular/common';
import {
  Component,
  inject,
  TemplateRef,
} from '@angular/core';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';
import { MarkdownViewerComponent } from 'src/app/shared/markdown-viewer/markdown-viewer.component';

import { HomeCoarComponent } from '../../../../app/home-page/home-coar/home-coar.component';
import { HomePageComponent as BaseComponent } from '../../../../app/home-page/home-page.component';
import { SuggestionsPopupComponent } from '../../../../app/notifications/suggestions/popup/suggestions-popup.component';
import { OscrisHeroSearchComponent } from '../shared/hero-search/hero-search.component';
import { OscrisKpiCardsComponent } from '../shared/kpi-cards/kpi-cards.component';
import { OscrisMetricsChartComponent } from '../shared/metrics-chart/metrics-chart.component';
import { OscrisRecentDocumentsComponent } from '../shared/recent-documents/recent-documents.component';
import { OscrisRegionMapComponent } from '../shared/region-map/region-map.component';
import { OscrisSubjectLinksComponent } from '../shared/subject-areas/subject-links.component';
import { OscrisTopInstitutionsComponent } from '../shared/top-institutions/top-institutions.component';

/**
 * Home de OSCRIS: hero con buscador, tarjetas KPI por entidad, investigación reciente e instituciones.
 */
@Component({
  selector: 'ds-themed-home-page',
  styleUrls: ['./home-page.component.scss'],
  templateUrl: './home-page.component.html',
  imports: [
    AsyncPipe,
    HomeCoarComponent,
    MarkdownViewerComponent,
    OscrisHeroSearchComponent,
    OscrisKpiCardsComponent,
    OscrisMetricsChartComponent,
    OscrisRecentDocumentsComponent,
    OscrisRegionMapComponent,
    OscrisSubjectLinksComponent,
    OscrisTopInstitutionsComponent,
    SuggestionsPopupComponent,
    TranslateModule,
  ],
})
export class HomePageComponent extends BaseComponent {

  private readonly modal = inject(NgbModal);

  /** Abre el mapa de la red regional en una ventana flotante grande */
  openMap(template: TemplateRef<unknown>): void {
    this.modal.open(template, { size: 'xl', centered: true, scrollable: false, ariaLabelledBy: 'oscris-map-modal-title' });
  }
}
