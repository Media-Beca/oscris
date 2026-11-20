import { AsyncPipe } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DSpaceObject } from '@dspace/core/shared/dspace-object.model';
import { Item } from '@dspace/core/shared/item.model';
import { TranslateModule } from '@ngx-translate/core';
import { Observable } from 'rxjs';

import { OscrisDocumentCardComponent } from '../document-card/document-card.component';
import { OscrisStatsService } from '../oscris-stats.service';

/** Cuántos documentos recientes se muestran en la home */
const RECENT_SIZE = 5;

/**
 * Lista de documentos recientes de la home ("Featured Research" del diseño). A diferencia de la lista nativa de
 * DSpace, que mezcla ítems de cualquier tipo (investigadores, instituciones...), solo muestra publicaciones.
 */
@Component({
  selector: 'ds-oscris-recent-documents',
  templateUrl: './recent-documents.component.html',
  styleUrls: ['./recent-documents.component.scss'],
  imports: [
    AsyncPipe,
    OscrisDocumentCardComponent,
    RouterLink,
    TranslateModule,
  ],
})
export class OscrisRecentDocumentsComponent {

  readonly documents$: Observable<DSpaceObject[]>;

  constructor(protected stats: OscrisStatsService) {
    this.documents$ = this.stats.latest('publication', RECENT_SIZE);
  }

  asItem(dso: DSpaceObject): Item {
    return dso as Item;
  }
}
