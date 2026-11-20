import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Context } from '@dspace/core/shared/context.model';
import { ViewMode } from '@dspace/core/shared/view-mode.model';
import { TranslateModule } from '@ngx-translate/core';

import { OrgUnitSearchResultListElementComponent as BaseComponent } from '../../../../../../../../app/entity-groups/research-entities/item-list-elements/search-result-list-elements/org-unit/org-unit-search-result-list-element.component';
import { MetadataDirective } from '../../../../../../../../app/shared/metadata.directive';
import { listableObjectComponent } from '../../../../../../../../app/shared/object-collection/shared/listable-object/listable-object.decorator';

/**
 * Resultado de búsqueda de una institución: tarjeta con nombre, ubicación, descripción y conteos
 * de documentos e investigadores.
 */
@listableObjectComponent('OrgUnitSearchResult', ViewMode.ListElement, Context.Any, 'oscris')
@listableObjectComponent('OrgUnitSearchResult', ViewMode.GridElement, Context.Any, 'oscris')
@Component({
  selector: 'ds-org-unit-search-result-list-element',
  styleUrls: ['./org-unit-search-result-list-element.component.scss'],
  templateUrl: './org-unit-search-result-list-element.component.html',
  imports: [
    MetadataDirective,
    RouterLink,
    TranslateModule,
  ],
})
export class OrgUnitSearchResultListElementComponent extends BaseComponent {

  get location(): string | null {
    const city = this.dso.firstMetadataValue('organization.address.addressLocality');
    const country = this.dso.firstMetadataValue('organization.address.addressCountry');
    return [city, country].filter(Boolean).join(', ') || null;
  }

  get documents(): number {
    return this.dso.allMetadataValues('relation.isPublicationOfOrgUnit').length;
  }

  get researchers(): number {
    return this.dso.allMetadataValues('relation.isPersonOfOrgUnit').length;
  }
}
