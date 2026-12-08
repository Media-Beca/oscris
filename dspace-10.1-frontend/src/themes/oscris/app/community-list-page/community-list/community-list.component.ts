import {
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { DSONameService } from '@dspace/core/breadcrumbs/dso-name.service';
import { getCommunityPageRoute } from '@dspace/core/router/utils/dso-route.utils';
import {
  TranslateModule,
  TranslateService,
} from '@ngx-translate/core';
import { map } from 'rxjs/operators';

import {
  countryName,
  findRegionCountry,
  REGION_COUNTRIES,
} from '../../shared/region-map/region-countries';
import { RegionLinksService } from '../../shared/region-map/region-links.service';

interface CountryTile {
  iso2: string;
  name: string;
  flag: string;
  /** Página de la comunidad del país; null si todavía no tiene documentos */
  route: string | null;
  /** Aún no se sabe si tiene documentos */
  loading: boolean;
}

/**
 * Lista de países: sustituye al árbol de comunidades por un mosaico con la bandera y el nombre de los 14 países de la
 * región. Los que todavía no tienen documentos salen atenuados con "Próximamente". Las comunidades de nivel superior que
 * no sean un país (si se crean) se listan debajo para que no queden inaccesibles.
 */
@Component({
  selector: 'ds-themed-community-list',
  templateUrl: './community-list.component.html',
  styleUrls: ['./community-list.component.scss'],
  imports: [
    RouterLink,
    TranslateModule,
  ],
})
export class CommunityListComponent {

  private readonly regionLinks = inject(RegionLinksService);
  private readonly names = inject(DSONameService);
  private readonly translate = inject(TranslateService);

  private readonly counts = toSignal(this.regionLinks.counts$);
  private readonly language = toSignal(this.translate.onLangChange.pipe(map((event) => event.lang)),
    { initialValue: this.translate.getCurrentLang() });

  readonly tiles = computed<CountryTile[]>(() => {
    const counts = this.counts();
    const language = this.language();
    return REGION_COUNTRIES.map((country) => {
      const loaded = counts?.find((entry) => entry.iso2 === country.iso2 && entry.count > 0);
      return {
        iso2: country.iso2,
        name: countryName(country, language),
        flag: `assets/oscris/images/flags/${country.iso2.toLowerCase()}.svg`,
        route: loaded ? getCommunityPageRoute(loaded.uuid) : null,
        loading: !counts,
      };
    }).sort((a, b) => a.name.localeCompare(b.name, language));
  });

  readonly others = toSignal(this.regionLinks.topCommunities$.pipe(
    map((top) => top
      .filter((community) => !findRegionCountry(community.firstMetadataValue('dc.title') ?? ''))
      .map((community) => ({ name: this.names.getName(community), route: getCommunityPageRoute(community.uuid) }))),
  ), { initialValue: [] });
}
