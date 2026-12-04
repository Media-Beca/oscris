import {
  Component,
  Input,
  OnInit,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DSONameService } from '@dspace/core/breadcrumbs/dso-name.service';
import { getItemPageRoute } from '@dspace/core/router/utils/dso-route.utils';
import { Item } from '@dspace/core/shared/item.model';
import { ThemedBadgesComponent } from 'src/app/shared/object-collection/shared/badges/themed-badges.component';

import { OscrisDocumentMetricsComponent } from '../document-metrics/document-metrics.component';

/** Autores que se nombran en la tarjeta; el resto se resume como "et al." */
const MAX_AUTHORS = 4;

/**
 * Tarjeta de documento de las fichas de investigador e institución (año, badges, título, autores y resumen).
 */
@Component({
  selector: 'ds-oscris-document-card',
  templateUrl: './document-card.component.html',
  styleUrls: ['./document-card.component.scss'],
  imports: [
    OscrisDocumentMetricsComponent,
    RouterLink,
    ThemedBadgesComponent,
  ],
})
export class OscrisDocumentCardComponent implements OnInit {

  @Input() item: Item;

  title: string;
  route: string;
  year: string | null;
  /** "Autor 1; Autor 2 (Revista)", con lo que haya disponible */
  byline: string;
  abstract: string | null;

  constructor(protected nameService: DSONameService) {
  }

  ngOnInit(): void {
    this.title = this.nameService.getName(this.item);
    this.route = getItemPageRoute(this.item);
    this.year = this.item.firstMetadataValue('dc.date.issued')?.match(/\d{4}/)?.[0] ?? null;
    const authorList = this.item.allMetadataValues('dc.contributor.author');
    const authors = authorList.slice(0, MAX_AUTHORS).join('; ') + (authorList.length > MAX_AUTHORS ? ' et al.' : '');
    const source = this.item.firstMetadataValue('journal.title')
      ?? this.item.firstMetadataValue('dc.relation.ispartof')
      ?? this.item.firstMetadataValue('dc.publisher')
      ?? '';
    this.byline = authors && source ? `${authors} (${source})` : authors || source;
    this.abstract = this.item.firstMetadataValue('dc.description.abstract') ?? null;
  }
}
