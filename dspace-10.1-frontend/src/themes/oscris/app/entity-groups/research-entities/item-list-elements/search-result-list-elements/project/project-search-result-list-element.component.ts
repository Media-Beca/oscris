import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Context } from '@dspace/core/shared/context.model';
import { ViewMode } from '@dspace/core/shared/view-mode.model';
import { TranslateModule } from '@ngx-translate/core';

import { ProjectSearchResultListElementComponent as BaseComponent } from '../../../../../../../../app/entity-groups/research-entities/item-list-elements/search-result-list-elements/project/project-search-result-list-element.component';
import { MetadataDirective } from '../../../../../../../../app/shared/metadata.directive';
import { ThemedBadgesComponent } from '../../../../../../../../app/shared/object-collection/shared/badges/themed-badges.component';
import { listableObjectComponent } from '../../../../../../../../app/shared/object-collection/shared/listable-object/listable-object.decorator';

/**
 * Resultado de búsqueda de un proyecto: tarjeta con badge, título, investigador principal y programa,
 * y temas.
 */
@listableObjectComponent('ProjectSearchResult', ViewMode.ListElement, Context.Any, 'oscris')
@listableObjectComponent('ProjectSearchResult', ViewMode.GridElement, Context.Any, 'oscris')
@Component({
  selector: 'ds-project-search-result-list-element',
  styleUrls: ['./project-search-result-list-element.component.scss'],
  templateUrl: './project-search-result-list-element.component.html',
  imports: [
    MetadataDirective,
    RouterLink,
    ThemedBadgesComponent,
    TranslateModule,
  ],
})
export class ProjectSearchResultListElementComponent extends BaseComponent {

  get investigator(): string | null {
    return this.dso.firstMetadataValue('project.investigator') ?? null;
  }

  /** Programa o fuente de financiación, cuando consta */
  get programme(): string | null {
    return this.dso.firstMetadataValue('dc.description') ?? null;
  }

  get subjects(): string[] {
    return this.dso.allMetadataValues('dc.subject').slice(0, 4);
  }
}
