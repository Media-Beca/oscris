import { AsyncPipe } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Context } from '@dspace/core/shared/context.model';
import { ViewMode } from '@dspace/core/shared/view-mode.model';
import { TranslateModule } from '@ngx-translate/core';

import { PersonSearchResultListElementComponent as BaseComponent } from '../../../../../../../../app/entity-groups/research-entities/item-list-elements/search-result-list-elements/person/person-search-result-list-element.component';
import { MetadataDirective } from '../../../../../../../../app/shared/metadata.directive';
import { listableObjectComponent } from '../../../../../../../../app/shared/object-collection/shared/listable-object/listable-object.decorator';
import { ThemedThumbnailComponent } from '../../../../../../../../app/thumbnail/themed-thumbnail.component';

/**
 * Resultado de búsqueda de un investigador: tarjeta con avatar, nombre, cargo y conteos de documentos,
 * proyectos e instituciones (tomados de las relaciones del ítem).
 */
@listableObjectComponent('PersonSearchResult', ViewMode.ListElement, Context.Any, 'oscris')
@listableObjectComponent('PersonSearchResult', ViewMode.GridElement, Context.Any, 'oscris')
@Component({
  selector: 'ds-person-search-result-list-element',
  styleUrls: ['./person-search-result-list-element.component.scss'],
  templateUrl: './person-search-result-list-element.component.html',
  imports: [
    AsyncPipe,
    MetadataDirective,
    RouterLink,
    ThemedThumbnailComponent,
    TranslateModule,
  ],
})
export class PersonSearchResultListElementComponent extends BaseComponent {

  get jobTitle(): string | null {
    return this.dso.firstMetadataValue('person.jobTitle') ?? null;
  }

  get documents(): number {
    return this.dso.allMetadataValues('relation.isPublicationOfAuthor').length;
  }

  get projects(): number {
    return this.dso.allMetadataValues('relation.isProjectOfPerson').length;
  }

  get institutions(): number {
    return this.dso.allMetadataValues('relation.isOrgUnitOfPerson').length;
  }
}
