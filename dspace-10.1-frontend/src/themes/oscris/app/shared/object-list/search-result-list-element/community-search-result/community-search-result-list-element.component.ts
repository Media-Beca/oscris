import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Context } from '@dspace/core/shared/context.model';
import { CommunitySearchResult } from '@dspace/core/shared/object-collection/community-search-result.model';
import { ViewMode } from '@dspace/core/shared/view-mode.model';

import { MetadataDirective } from '../../../../../../../app/shared/metadata.directive';
import { ThemedBadgesComponent } from '../../../../../../../app/shared/object-collection/shared/badges/themed-badges.component';
import { listableObjectComponent } from '../../../../../../../app/shared/object-collection/shared/listable-object/listable-object.decorator';
import { CommunitySearchResultListElementComponent as BaseComponent } from '../../../../../../../app/shared/object-list/search-result-list-element/community-search-result/community-search-result-list-element.component';

/**
 * Resultado de búsqueda de una comunidad: tarjeta como las demás, con su etiqueta de tipo, el nombre y la descripción.
 * La plantilla de DSpace reserva a la izquierda el hueco de una miniatura que estos resultados no tienen.
 */
@listableObjectComponent(CommunitySearchResult, ViewMode.ListElement, Context.Any, 'oscris')
@Component({
  selector: 'ds-community-search-result-list-element',
  templateUrl: './community-search-result-list-element.component.html',
  imports: [
    MetadataDirective,
    RouterLink,
    ThemedBadgesComponent,
  ],
})
export class CommunitySearchResultListElementComponent extends BaseComponent {}
