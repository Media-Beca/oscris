import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

import {
  areaQuery,
  SubjectAreaId,
} from './subject-areas';

/** Accesos del encabezado a los documentos de Salud y de Medio ambiente */
@Component({
  selector: 'ds-oscris-subject-links',
  templateUrl: './subject-links.component.html',
  styleUrls: ['./subject-links.component.scss'],
  imports: [
    RouterLink,
    TranslateModule,
  ],
})
export class OscrisSubjectLinksComponent {

  readonly links = (['health', 'environment'] as SubjectAreaId[]).map((area) => ({
    area,
    queryParams: { configuration: 'publication', query: areaQuery(area) },
  }));
}
