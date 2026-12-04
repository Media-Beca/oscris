import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
} from '@angular/core';
import {
  RouterModule,
  RouterOutlet,
} from '@angular/router';
import { Community } from '@dspace/core/shared/community.model';
import { TranslateModule } from '@ngx-translate/core';

import { CommunityPageComponent as BaseComponent } from '../../../../app/community-page/community-page.component';
import { fadeInOut } from '../../../../app/shared/animations/fade';
import { ThemedComcolPageContentComponent } from '../../../../app/shared/comcol/comcol-page-content/themed-comcol-page-content.component';
import { ThemedComcolPageHandleComponent } from '../../../../app/shared/comcol/comcol-page-handle/themed-comcol-page-handle.component';
import { ComcolPageHeaderComponent } from '../../../../app/shared/comcol/comcol-page-header/comcol-page-header.component';
import { ComcolPageLogoComponent } from '../../../../app/shared/comcol/comcol-page-logo/comcol-page-logo.component';
import { DsoEditMenuComponent } from '../../../../app/shared/dso-page/dso-edit-menu/dso-edit-menu.component';
import { ErrorComponent } from '../../../../app/shared/error/error.component';
import { ThemedLoadingComponent } from '../../../../app/shared/loading/themed-loading.component';
import { VarDirective } from '../../../../app/shared/utils/var.directive';
import { OscrisCommunityBrowseComponent } from '../shared/community-browse/community-browse.component';
import { findRegionCountry } from '../shared/region-map/region-countries';

@Component({
  selector: 'ds-themed-community-page',
  templateUrl: './community-page.component.html',
  styleUrls: ['../../../../app/community-page/community-page.component.scss', './community-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  animations: [fadeInOut],
  imports: [
    AsyncPipe,
    ComcolPageHeaderComponent,
    ComcolPageLogoComponent,
    DsoEditMenuComponent,
    ErrorComponent,
    OscrisCommunityBrowseComponent,
    RouterModule,
    RouterOutlet,
    ThemedComcolPageContentComponent,
    ThemedComcolPageHandleComponent,
    ThemedLoadingComponent,
    TranslateModule,
    VarDirective,
  ],
})
export class CommunityPageComponent extends BaseComponent {

  /** Bandera si la comunidad es un país de la región */
  flag(community: Community): string | null {
    const country = findRegionCountry(community.firstMetadataValue('dc.title') ?? '');
    return country ? `assets/oscris/images/flags/${country.iso2.toLowerCase()}.svg` : null;
  }
}
