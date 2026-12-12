import {
  AsyncPipe,
  isPlatformBrowser,
  NgTemplateOutlet,
} from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  forwardRef,
  inject,
  OnInit,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  SortDirection,
  SortOptions,
} from '@dspace/core/cache/models/sort-options.model';
import { DSpaceObjectType } from '@dspace/core/shared/dspace-object-type.model';
import { PaginatedSearchOptions } from '@dspace/core/shared/search/models/paginated-search-options.model';
import { TranslateModule } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import {
  map,
  switchMap,
} from 'rxjs/operators';

import { pushInOut } from '../../../../../app/shared/animations/push';
import { SearchComponent as BaseComponent } from '../../../../../app/shared/search/search.component';
import { SearchLabelsComponent } from '../../../../../app/shared/search/search-labels/search-labels.component';
import { ThemedSearchResultsComponent } from '../../../../../app/shared/search/search-results/themed-search-results.component';
import { ThemedSearchSidebarComponent } from '../../../../../app/shared/search/search-sidebar/themed-search-sidebar.component';
import { ThemedSearchFormComponent } from '../../../../../app/shared/search-form/themed-search-form.component';
import { PageWithSidebarComponent } from '../../../../../app/shared/sidebar/page-with-sidebar.component';
import { ViewModeSwitchComponent } from '../../../../../app/shared/view-mode-switch/view-mode-switch.component';
import {
  AreaQuery,
  parseAreaQuery,
} from '../subject-areas/subject-areas';
import { OscrisSearchHost } from './oscris-search-host';
import { OscrisSearchHeaderComponent } from './search-header/search-header.component';
import { OscrisSharedFilterComponent } from './shared-filter/shared-filter.component';
import {
  OscrisSharedSearchService,
  SharedSearch,
} from './shared-filter/shared-search.service';

/** Campos de orden que se añadirán al backend (citas de OpenAlex y documentos en OSCRIS); aparecen cuando existan */
export const SORT_CITATIONS = 'oscris.citations';
export const SORT_WORKS = 'oscris.works';

/**
 * Opciones del selector "Ordenar por", en orden de utilidad para la cienciometría. Cada página muestra solo las que su
 * configuración del backend admite (por campo; la dirección la fija esta lista). Quedan fuera, aunque el backend las
 * ofrezca, las que no sirven al usuario: "Añadidos recientemente" (fecha de carga en OSCRIS, que solo refleja los
 * lotes de importación), las fechas de nacimiento y de fundación (sin datos) y el nombre de pila (person.givenName,
 * vacío: la carga de OpenAlex guarda el nombre completo en person.familyName, que por eso se rotula "Nombre (A-Z)").
 *   Documentos:     Relevancia* · Más recientes · Más antiguos · Más citados · Título (A-Z)
 *   Perfiles:       Relevancia* · Con más publicaciones · Más citados · Nombre (A-Z)
 *   Instituciones:  Relevancia* · Con más publicaciones · Nombre (A-Z) · País (A-Z) · Ciudad (A-Z)
 *   (* solo cuando hay texto de búsqueda)
 */
export const CURATED_SORTS: [string, SortDirection][] = [
  ['score', SortDirection.DESC],
  [SORT_WORKS, SortDirection.DESC],
  ['dc.date.issued', SortDirection.DESC],
  ['dc.date.issued', SortDirection.ASC],
  [SORT_CITATIONS, SortDirection.DESC],
  ['person.familyName', SortDirection.ASC],
  ['organization.legalName', SortDirection.ASC],
  ['organization.address.addressCountry', SortDirection.ASC],
  ['organization.address.addressLocality', SortDirection.ASC],
  ['dc.title', SortDirection.ASC],
];

/**
 * Orden por defecto sin texto de búsqueda, por preferencia: el primero que admita la configuración. Hoy: documentos,
 * más recientes; investigadores, apellido; instituciones, nombre; proyectos, título. Con los campos nuevos: documentos,
 * más citados; investigadores e instituciones, con más publicaciones.
 */
export const BROWSE_SORTS: [string, SortDirection][] = [
  [SORT_WORKS, SortDirection.DESC],
  [SORT_CITATIONS, SortDirection.DESC],
  ['dc.date.issued', SortDirection.DESC],
  ['person.familyName', SortDirection.ASC],
  ['organization.legalName', SortDirection.ASC],
  ['dc.title', SortDirection.ASC],
];

/** Opciones del selector: las de CURATED_SORTS que admite la configuración; Relevancia solo con texto de búsqueda */
export function curateSortOptions(available: SortOptions[], withText: boolean): SortOptions[] {
  const fields = new Set((available ?? []).map((option) => option.field));
  return CURATED_SORTS
    .filter(([field]) => fields.has(field) && (field !== 'score' || withText))
    .map(([field, direction]) => new SortOptions(field, direction));
}

/** El primer orden de BROWSE_SORTS que admite la configuración, o undefined */
export function pickBrowseSort(available: SortOptions[]): SortOptions | undefined {
  const fields = new Set((available ?? []).map((option) => option.field));
  const found = BROWSE_SORTS.find(([field]) => fields.has(field));
  return found ? new SortOptions(found[0], found[1]) : undefined;
}

/** Hay texto que puntuar (no vacío ni el comodín "*") */
export function hasSearchText(query: string | null | undefined): boolean {
  const text = (query ?? '').trim();
  return text.length > 0 && text !== '*';
}

/**
 * Búsqueda de DSpace con dos ajustes. El primero: cambiar entre lista y mosaico no vuelve a pedir ni a vaciar los resultados.
 *
 * En DSpace, al pulsar el botón lista/mosaico `changeViewMode()` vacía los resultados y confía en que el cambio de
 * opciones vuelva a lanzar la consulta. Pero si antes se navegó entre pantallas de búsqueda (p. ej. Investigadores en
 * mosaico → Documentos), las opciones conservan el modo de vista anterior, el cambio no se detecta, la consulta no se
 * relanza y la pantalla se queda cargando para siempre. El modo de vista solo cambia cómo se dibujan los resultados,
 * no cuáles son: aquí no se vacían, y si es lo único que cambia tampoco se vuelve a consultar.
 *
 * El segundo: sin texto de búsqueda no se ordena por relevancia, que entonces no significa nada (ver withBrowseSort).
 */
@Component({
  selector: 'ds-themed-search',
  styleUrls: ['../../../../../app/shared/search/search.component.scss'],
  templateUrl: './search.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  animations: [pushInOut],
  providers: [
    // El proveedor tiene que apuntar a esta misma clase, no al envoltorio Themed (que no se puede referenciar aquí)
    // eslint-disable-next-line dspace-angular-ts/themed-component-usages
    { provide: OscrisSearchHost, useExisting: forwardRef(() => SearchComponent) },
  ],
  imports: [
    AsyncPipe,
    NgTemplateOutlet,
    OscrisSearchHeaderComponent,
    OscrisSharedFilterComponent,
    PageWithSidebarComponent,
    SearchLabelsComponent,
    ThemedSearchFormComponent,
    ThemedSearchResultsComponent,
    ThemedSearchSidebarComponent,
    TranslateModule,
    ViewModeSwitchComponent,
  ],
})
export class SearchComponent extends BaseComponent implements OnInit {

  private readonly sharedSearch = inject(OscrisSharedSearchService);
  private readonly activatedRoute = inject(ActivatedRoute);

  /** Si se está viendo un área temática del encabezado: el buscador no enseña su consulta, sino una etiqueta */
  readonly area$: Observable<AreaQuery | null> = this.searchOptions$.pipe(
    map((options) => parseAreaQuery(options?.query)),
  );

  /**
   * Si se están buscando los documentos compartidos con otro país (el enlace del mapa), los nombres de los dos países. El
   * buscador no enseña entonces el código de la comunidad: lo sustituyen la etiqueta y el título de la página.
   */
  readonly shared$: Observable<SharedSearch | null> = this.searchOptions$.pipe(
    switchMap((options) => this.sharedSearch.describe(options?.query, options?.scope)),
  );

  /** Nombre de la entidad desde la que se abrió la búsqueda ("ver todos" de una ficha), si se pasó en la dirección */
  readonly entityTitle$: Observable<string | null> = this.activatedRoute.queryParamMap.pipe(
    map((params) => params.get('entityTitle')),
  );

  /** En la página de un país el título de la búsqueda sobra */
  get onCommunityPage(): boolean {
    return this.router.url.startsWith('/communities/');
  }

  /** Quita el área temática y conserva lo que el usuario haya escrito */
  removeArea(area: AreaQuery): void {
    void this.router.navigate([], {
      relativeTo: this.activatedRoute,
      queryParams: { 'query': area.rest || null, 'spc.page': 1 },
      queryParamsHandling: 'merge',
    });
  }

  /**
   * La página de un país (una comunidad) muestra de entrada solo sus documentos; investigadores e instituciones se ven al
   * elegirlos en el filtro "Tipo de ítem". La configuración va en la dirección para que los filtros usen la misma.
   */
  private showDocumentsOnCommunityPage(): void {
    if (this.configuration !== 'community') {
      return;
    }
    this.configuration = 'publication';
    if (isPlatformBrowser(this.platformId) && !this.activatedRoute.snapshot.queryParamMap.has('configuration')) {
      void this.router.navigate([], {
        relativeTo: this.activatedRoute,
        queryParams: { configuration: 'publication' },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  /** No vaciar los resultados al cambiar de vista (ver la explicación de la clase) */
  public changeViewMode(): void {
    // Intencionadamente vacío
  }

  /**
   * La búsqueda general solo devuelve ítems (documentos, investigadores, instituciones, proyectos). Las comunidades
   * (los países) y las colecciones son contenedores, no contenido: a un país se llega por el selector de ámbito de
   * la barra de búsqueda y las comunidades se examinan desde "Comunidades". Las búsquedas con configuración propia
   * (documentos, investigadores...) ya devuelven solo ítems.
   */
  protected getSearchOptions(): Observable<PaginatedSearchOptions> {
    return super.getSearchOptions().pipe(map((options) => {
      const general = !options.configuration || options.configuration === 'default';
      if (!general || options.dsoTypes?.length) {
        return options;
      }
      return Object.assign(new PaginatedSearchOptions({}), options, { dsoTypes: [DSpaceObjectType.ITEM] });
    }));
  }

  ngOnInit(): void {
    // retrieveSearchResults es privado en el componente base: se envuelve en la instancia, antes de que ngOnInit
    // del componente base se suscriba a los cambios de opciones.
    const retrieveSearchResults = (this as any).retrieveSearchResults.bind(this);
    (this as any).retrieveSearchResults = (original: any) => {
      const searchOptions = this.withBrowseSort(original);
      if (this.onlyViewModeChanged(searchOptions)) {
        // Solo cambia la vista: se guardan las opciones nuevas y se deja el resultado como está
        this.lastSearchOptions = searchOptions;
        return;
      }
      retrieveSearchResults(searchOptions);
    };
    this.showDocumentsOnCommunityPage();
    super.ngOnInit();
  }

  /**
   * "Relevancia" (score) es lo bien que encaja cada resultado con el texto buscado: sin texto todos puntúan igual y el
   * orden es arbitrario. Sin texto, y si el usuario no ha elegido un orden en la dirección, se ordena por el primero
   * disponible de BROWSE_SORTS (más recientes, apellido, nombre, título) y "Relevancia" no se ofrece en el selector.
   */
  private withBrowseSort(searchOptions: PaginatedSearchOptions): PaginatedSearchOptions {
    // Lo que admite la configuración (el componente base acaba de publicarlo); el selector muestra la lista curada
    const list: SortOptions[] = this.sortOptionsList$.value ?? [];
    const withText = hasSearchText(searchOptions?.query);
    this.sortOptionsList$.next(curateSortOptions(list, withText));
    if (withText) {
      return searchOptions;
    }
    const explicit = this.activatedRoute.snapshot.queryParamMap.has(`${this.paginationId}.sf`);
    if (explicit || searchOptions?.sort?.field !== 'score') {
      return searchOptions;
    }
    const browse = pickBrowseSort(list);
    if (!browse) {
      return searchOptions;
    }
    const adjusted = new PaginatedSearchOptions(Object.assign({}, searchOptions, { sort: browse }));
    this.currentSortOptions$.next(browse);
    this.searchOptions$.next(adjusted);
    return adjusted;
  }

  /** Cierto si las opciones nuevas solo difieren de las últimas consultadas en el modo de vista y ya hay resultados */
  private onlyViewModeChanged(searchOptions: any): boolean {
    const completed = this.resultsRD$.value?.hasCompleted;
    if (!this.lastSearchOptions || !completed) {
      return false;
    }
    const withoutView = (options: any) => JSON.stringify({ ...options, view: undefined });
    return withoutView(searchOptions) === withoutView(this.lastSearchOptions);
  }
}
