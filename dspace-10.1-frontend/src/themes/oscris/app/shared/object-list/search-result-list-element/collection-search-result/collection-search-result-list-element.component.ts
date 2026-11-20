import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Context } from '@dspace/core/shared/context.model';
import { CollectionSearchResult } from '@dspace/core/shared/object-collection/collection-search-result.model';
import { ViewMode } from '@dspace/core/shared/view-mode.model';

import { MetadataDirective } from '../../../../../../../app/shared/metadata.directive';
import { ThemedBadgesComponent } from '../../../../../../../app/shared/object-collection/shared/badges/themed-badges.component';
import { listableObjectComponent } from '../../../../../../../app/shared/object-collection/shared/listable-object/listable-object.decorator';
import { CollectionSearchResultListElementComponent as BaseComponent } from '../../../../../../../app/shared/object-list/search-result-list-element/collection-search-result/collection-search-result-list-element.component';

/**
 * Resultado de búsqueda de una colección: tarjeta como las demás, con su etiqueta de tipo, el nombre y la descripción.
 * La plantilla de DSpace reserva a la izquierda el hueco de una miniatura que estos resultados no tienen.
 */
@listableObjectComponent(CollectionSearchResult, ViewMode.ListElement, Context.Any, 'oscris')
@Component({
  selector: 'ds-collection-search-result-list-element',
  templateUrl: './collection-search-result-list-element.component.html',
  imports: [
    MetadataDirective,
    RouterLink,
    ThemedBadgesComponent,
  ],
})
export class CollectionSearchResultListElementComponent extends BaseComponent {}
