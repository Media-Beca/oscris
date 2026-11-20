import { AsyncPipe } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DSONameService } from '@dspace/core/breadcrumbs/dso-name.service';
import { getDSORoute } from '@dspace/core/router/utils/dso-route.utils';
import { DSpaceObject } from '@dspace/core/shared/dspace-object.model';
import { TranslateModule } from '@ngx-translate/core';
import { Observable } from 'rxjs';

import { OscrisStatsService } from '../oscris-stats.service';

/**
 * Lista lateral "Top Institutions" de la home: instituciones (entidad OrgUnit) del repositorio.
 */
@Component({
  selector: 'ds-oscris-top-institutions',
  templateUrl: './top-institutions.component.html',
  styleUrls: ['./top-institutions.component.scss'],
  imports: [
    AsyncPipe,
    RouterLink,
    TranslateModule,
  ],
})
export class OscrisTopInstitutionsComponent {

  readonly institutions$: Observable<DSpaceObject[]>;

  constructor(
    protected stats: OscrisStatsService,
    protected nameService: DSONameService,
  ) {
    this.institutions$ = this.stats.top('orgunit', 6);
  }

  name(dso: DSpaceObject): string {
    return this.nameService.getName(dso);
  }

  route(dso: DSpaceObject): string {
    return getDSORoute(dso);
  }

  /** País de la institución, si está registrado en sus metadatos */
  country(dso: DSpaceObject): string {
    return dso.firstMetadataValue('organization.address.addressCountry') ?? '';
  }
}
