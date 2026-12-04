import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Context } from '@dspace/core/shared/context.model';
import { ItemSearchResult } from '@dspace/core/shared/object-collection/item-search-result.model';
import { ViewMode } from '@dspace/core/shared/view-mode.model';
import { TranslateModule } from '@ngx-translate/core';

import { MetadataDirective } from '../../../../../../../../../app/shared/metadata.directive';
import { MetadataLinkViewComponent } from '../../../../../../../../../app/shared/metadata-link-view/metadata-link-view.component';
import { ThemedBadgesComponent } from '../../../../../../../../../app/shared/object-collection/shared/badges/themed-badges.component';
import { listableObjectComponent } from '../../../../../../../../../app/shared/object-collection/shared/listable-object/listable-object.decorator';
import { ItemSearchResultListElementComponent as BaseComponent } from '../../../../../../../../../app/shared/object-list/search-result-list-element/item-search-result/item-types/item/item-search-result-list-element.component';
import { OscrisDocumentMetricsComponent } from '../../../../../document-metrics/document-metrics.component';

/** Autores que se nombran en el resultado; el resto se resume como "et al." */
const MAX_AUTHORS = 4;

/**
 * Resultado de búsqueda de un documento: tarjeta con badges (tipo y acceso), año, título, autores, resumen
 * y pie con revista/editorial y enlace a la ficha. Los autores enlazan a su perfil cuando son entidades Person.
 */
@listableObjectComponent('PublicationSearchResult', ViewMode.ListElement, Context.Any, 'oscris')
@listableObjectComponent('PublicationSearchResult', ViewMode.GridElement, Context.Any, 'oscris')
@listableObjectComponent(ItemSearchResult, ViewMode.ListElement, Context.Any, 'oscris')
@listableObjectComponent(ItemSearchResult, ViewMode.GridElement, Context.Any, 'oscris')
@Component({
  selector: 'ds-item-search-result-list-element',
  styleUrls: ['./item-search-result-list-element.component.scss'],
  templateUrl: './item-search-result-list-element.component.html',
  imports: [
    MetadataDirective,
    MetadataLinkViewComponent,
    OscrisDocumentMetricsComponent,
    RouterLink,
    ThemedBadgesComponent,
    TranslateModule,
  ],
})
export class ItemSearchResultListElementComponent extends BaseComponent {

  readonly maxAuthors = MAX_AUTHORS;

  get year(): string | null {
    return this.dso.firstMetadataValue('dc.date.issued')?.match(/\d{4}/)?.[0] ?? null;
  }

  /** Revista o, en su defecto, editorial */
  get source(): string | null {
    return this.dso.firstMetadataValue('journal.title')
      ?? this.dso.firstMetadataValue('dc.relation.ispartof')
      ?? this.dso.firstMetadataValue('dc.publisher')
      ?? null;
  }

  get authorCount(): number {
    return this.dso.allMetadata(this.authorMetadata, this.placeholderFilter).length;
  }
}
