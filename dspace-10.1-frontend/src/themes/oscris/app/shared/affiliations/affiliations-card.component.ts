import {
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  toObservable,
  toSignal,
} from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import {
  combineLatest,
  of,
  startWith,
  switchMap,
} from 'rxjs';

import {
  Affiliation,
  formatPeriod,
  OscrisAffiliationsService,
} from './affiliations.service';
import { OscrisOrgUnitLookupService } from './orgunit-lookup.service';

/** Instituciones que se ven antes de "Ver todas" */
const VISIBLE = 4;

/**
 * Tarjeta "Instituciones" de la ficha de investigador: número de instituciones y su trayectoria con fechas
 * desde-hasta o "actualidad" (ORCID o, si no, OpenAlex). Sin fechas disponibles muestra los nombres que conoce OSCRIS.
 */
@Component({
  selector: 'ds-oscris-affiliations-card',
  templateUrl: './affiliations-card.component.html',
  styleUrls: ['./affiliations-card.component.scss'],
  imports: [
    RouterLink,
    TranslateModule,
  ],
})
export class OscrisAffiliationsCardComponent {

  private readonly service = inject(OscrisAffiliationsService);
  private readonly lookup = inject(OscrisOrgUnitLookupService);

  /** Búsqueda con todas las instituciones del perfil en OSCRIS (la abre el número de la tarjeta) */
  readonly listParams = input<Record<string, string> | null>(null);

  readonly orcid = input<string | null>(null);
  readonly openalexId = input<string | null>(null);
  /** Nombres de las instituciones vinculadas en OSCRIS (sin fechas), para cuando no hay otra fuente */
  readonly fallbackNames = input<string[]>([]);
  /** Número de instituciones vinculadas en OSCRIS */
  readonly fallbackCount = input<number>(0);

  private readonly ids = computed(() => ({ orcid: this.orcid(), openalexId: this.openalexId() }));
  protected readonly affiliations = toSignal(
    toObservable(this.ids).pipe(switchMap(({ orcid, openalexId }) => this.service.byPerson$(orcid, openalexId))),
    { initialValue: undefined as Affiliation[] | null | undefined },
  );

  /** Trayectoria con fechas si hay; si no, los nombres de OSCRIS sin fechas */
  protected readonly items = computed<Affiliation[]>(() => {
    const list = this.affiliations();
    if (list?.length) {
      return list;
    }
    return this.fallbackNames().map((name) => ({ name, role: null, start: null, end: null, current: false, source: 'openalex' as const }));
  });
  protected readonly hasDates = computed(() => !!this.affiliations()?.length);
  protected readonly source = computed(() => this.affiliations()?.[0]?.source ?? null);
  protected readonly count = computed(() => {
    const list = this.affiliations();
    return list?.length ? new Set(list.map((a) => a.name)).size : this.fallbackCount();
  });

  /**
   * Ruta de la ficha en OSCRIS de cada institución de la lista (en el mismo orden), o null si no está en la plataforma
   * (se muestra sin enlace). Mientras se busca, todas son null.
   */
  protected readonly routes = toSignal(
    toObservable(this.items).pipe(switchMap((items) => items.length
      ? combineLatest(items.map((a) => this.lookup.route$(a).pipe(startWith(null as string | null))))
      : of([] as (string | null)[]))),
    { initialValue: [] as (string | null)[] },
  );

  /** Ruta de una institución por su posición en la lista completa */
  routeOf(affiliation: Affiliation): string | null {
    const index = this.items().indexOf(affiliation);
    return index >= 0 ? (this.routes()[index] ?? null) : null;
  }

  protected readonly expanded = signal(false);
  protected readonly visible = computed(() => this.expanded() ? this.items() : this.items().slice(0, VISIBLE));
  protected readonly hidden = computed(() => Math.max(0, this.items().length - VISIBLE));

  period(affiliation: Affiliation, present: string): string {
    return formatPeriod(affiliation, present);
  }
}
