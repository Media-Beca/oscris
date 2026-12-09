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

/**
 * Búsqueda de DSpace con un ajuste: cambiar entre lista y mosaico no vuelve a pedir ni a vaciar los resultados.
 *
 * En DSpace, al pulsar el botón lista/mosaico `changeViewMode()` vacía los resultados y confía en que el cambio de
 * opciones vuelva a lanzar la consulta. Pero si antes se navegó entre pantallas de búsqueda (p. ej. Investigadores en
 * mosaico → Documentos), las opciones conservan el modo de vista anterior, el cambio no se detecta, la consulta no se
 * relanza y la pantalla se queda cargando para siempre. El modo de vista solo cambia cómo se dibujan los resultados,
 * no cuáles son: aquí no se vacían, y si es lo único que cambia tampoco se vuelve a consultar.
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
    (this as any).retrieveSearchResults = (searchOptions: any) => {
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
