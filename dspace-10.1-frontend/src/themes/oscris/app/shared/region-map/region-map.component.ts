import { AsyncPipe } from '@angular/common';
import {
  Component,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { getCommunityPageRoute } from '@dspace/core/router/utils/dso-route.utils';
import {
  TranslateModule,
  TranslateService,
} from '@ngx-translate/core';
import {
  combineLatest,
  Observable,
} from 'rxjs';
import {
  map,
  startWith,
  tap,
} from 'rxjs/operators';

import { OscrisStatsService } from '../oscris-stats.service';
import {
  countryName,
  REGION_COUNTRIES,
  RegionCountry,
} from './region-countries';
import {
  RegionLinks,
  RegionLinksService,
} from './region-links.service';
import {
  buildMapModel,
  MapLink,
  MapModel,
  MapNode,
} from './region-map-model';
import {
  MapZoom,
  NO_ZOOM,
  panBy,
  toMapPoint,
  visibleArea,
  zoomAt,
} from './region-map-zoom';
import {
  MAP_HEIGHT,
  MAP_SHAPES,
  MAP_WIDTH,
  MapShape,
} from './region-projection';

/** Cuánto acerca cada pulsación de los botones de zoom */
const BUTTON_ZOOM = 1.6;
/** Píxeles que hay que arrastrar para que se considere un arrastre y no un clic */
const DRAG_THRESHOLD = 4;

/**
 * Mapa de la red regional de la home: el Caribe insular con un nodo por cada país de la región. El tamaño del círculo
 * es el número de instituciones (OrgUnit) del país, que es lo que el índice puede dar; los países sin instituciones
 * salen en gris. Al pulsar un país con instituciones se abre la página de su comunidad, la misma que abre su bandera en
 * la lista de comunidades, que muestra el listado de publicaciones del país. D3 solo calcula la proyección y los
 * trazados; Angular dibuja el SVG, de modo que también funciona con SSR.
 *
 * Entre los países que comparten documentos se dibuja una línea, más gruesa cuanto más documentos tienen en común. Esos
 * documentos no están duplicados: pertenecen a la vez a la comunidad de cada país. Las líneas llegan después de los nodos
 * (son decenas de consultas) y al pulsarlas se abre la búsqueda de esos documentos.
 *
 * Los botones acercan y alejan el mapa (la rueda del ratón no, para que siga desplazando la página) y arrastrando se
 * desplaza. Los nodos y las etiquetas mantienen su tamaño en pantalla al acercar.
 */
@Component({
  selector: 'ds-oscris-region-map',
  templateUrl: './region-map.component.html',
  styleUrls: ['./region-map.component.scss'],
  imports: [
    AsyncPipe,
    TranslateModule,
  ],
})
export class OscrisRegionMapComponent {

  /** Vista ampliada (dentro de la ventana flotante): más alta y sin el botón de ampliar */
  readonly expanded = input(false);
  /** Se pide abrir el mapa en la ventana flotante (la abre la página que contiene el mapa) */
  readonly expand = output<void>();
  /** Se ha pulsado un país o una línea y se va a navegar: la ventana flotante debe cerrarse */
  readonly navigating = output<void>();

  readonly width = MAP_WIDTH;
  readonly height = MAP_HEIGHT;
  readonly shapes = MAP_SHAPES;
  /**
   * Cuánto mide en pantalla una unidad del lienzo: el SVG cubre todo el recuadro (slice), así que es la mayor de las dos
   * proporciones. Se usa para colocar los avisos (HTML) sobre los puntos del SVG; las unidades `cq` son las del recuadro.
   */
  readonly scale = `max(100cqw / ${MAP_WIDTH}, 100cqh / ${MAP_HEIGHT})`;

  /** Zoom y desplazamiento actuales del mapa */
  readonly zoom = signal<MapZoom>(NO_ZOOM);
  private readonly canvas = viewChild<ElementRef<HTMLElement>>('canvas');
  /** Arrastre en curso: dónde estaba el cursor la última vez */
  private drag: { x: number, y: number } | null = null;
  /** El último gesto fue un arrastre: el clic que le sigue no debe abrir ninguna búsqueda */
  private dragged = false;
  /** Dedos que tocan el mapa ahora mismo (posición en pantalla de cada uno) */
  private readonly touches = new Map<number, { x: number, y: number }>();
  /** Pellizco en curso (dos dedos): distancia entre ellos y punto medio la última vez */
  private pinch: { distance: number, x: number, y: number } | null = null;

  /** Idioma de la interfaz: los países se nombran en español o en inglés según él */
  protected readonly translate = inject(TranslateService);
  private readonly language = toSignal(
    this.translate.onLangChange.pipe(map((event) => event.lang), startWith(this.translate.getCurrentLang())),
    { initialValue: this.translate.getCurrentLang() },
  );

  readonly model$: Observable<MapModel>;
  /** Código ISO alfa-2 del nodo bajo el cursor o con el foco */
  readonly hovered = signal<string | null>(null);
  /** Línea bajo el cursor (`ISO-ISO`) */
  readonly hoveredLink = signal<string | null>(null);

  /** UUID de la comunidad de cada país: abre sus publicaciones y los documentos que comparte con otros países */
  private communities = new Map<string, string>();

  constructor(
    protected stats: OscrisStatsService,
    protected router: Router,
    protected regionLinks: RegionLinksService,
  ) {
    const noLinks: RegionLinks = { communities: [], links: [] };
    this.model$ = combineLatest([
      this.stats.topFacetValues('orgunit', 'organizationAddressCountry', 100),
      // Documentos de cada país: de ellos depende el tamaño de los nodos (el mapa espera a tenerlos para no cambiar de tamaño)
      this.regionLinks.counts$,
      this.regionLinks.links$.pipe(startWith(noLinks)),
    ]).pipe(
      tap(([, , region]) => region.communities.forEach((community) => this.communities.set(community.iso2, community.uuid))),
      map(([values, documents, region]) => buildMapModel(values, region.links, documents)),
    );
  }

  /** Nombre del país en el idioma de la interfaz */
  name(country: RegionCountry): string {
    return countryName(country, this.language());
  }

  /** Nombre de un contorno del mapa: los de la región, traducidos; los demás, como vienen en la geometría */
  shapeName(shape: MapShape): string {
    const country = REGION_COUNTRIES.find((item) => item.numeric === shape.id);
    return country ? this.name(country) : shape.name;
  }

  /** Número de la leyenda en el idioma de la interfaz y en forma corta (10 mil, 1 mil, 100 / 10K, 1K, 100) */
  formatCount(value: number): string {
    return new Intl.NumberFormat(this.language(), { notation: 'compact' }).format(value);
  }

  key(link: MapLink): string {
    return `${link.a.iso2}-${link.b.iso2}`;
  }

  /** ¿La línea toca el país bajo el cursor o es la que está bajo el cursor? */
  isLinkActive(link: MapLink): boolean {
    const country = this.hovered();
    return this.hoveredLink() === this.key(link) || (!!country && (link.a.iso2 === country || link.b.iso2 === country));
  }

  /** Mientras se recorre un país o una línea, las demás líneas se atenúan */
  isLinkDimmed(link: MapLink): boolean {
    return (!!this.hovered() || !!this.hoveredLink()) && !this.isLinkActive(link);
  }

  /** Abre la búsqueda de los documentos que dos países comparten (los del primero que también están en el segundo) */
  openLink(link: MapLink): void {
    if (this.dragged) {
      return;
    }
    const scope = this.communities.get(link.a.iso2);
    const other = this.communities.get(link.b.iso2);
    if (scope && other) {
      this.navigating.emit();
      void this.router.navigate(['/search'], {
        queryParams: { configuration: 'publication', scope, query: RegionLinksService.sharedQuery(other) },
      });
    }
  }

  /**
   * Abre el listado de publicaciones del país del nodo: la misma página de comunidad que abre su bandera en la lista de
   * comunidades. Si el país aún no tiene comunidad, mantiene la búsqueda de instituciones para no dejar el nodo sin acción.
   */
  openNode(node: MapNode): void {
    if (this.dragged) {
      return;
    }
    const community = this.communities.get(node.country.iso2);
    if (community) {
      this.navigating.emit();
      void this.router.navigate([getCommunityPageRoute(community)]);
      return;
    }
    this.open(node.value);
  }

  /** Abre la búsqueda de instituciones de un país que no está en el mapa (los demás países de la lista) */
  open(value: string): void {
    if (this.dragged) {
      return;
    }
    this.navigating.emit();
    void this.router.navigate(['/search'], {
      queryParams: { 'configuration': 'orgunit', 'f.organizationAddressCountry': `${value},equals` },
    });
  }

  /** Transformación del contenido del mapa (países, líneas y nodos) con el zoom actual */
  viewportTransform(): string | null {
    const zoom = this.zoom();
    return zoom.k === NO_ZOOM.k ? null : `translate(${zoom.x} ${zoom.y}) scale(${zoom.k})`;
  }

  /** Los nodos y sus etiquetas se contra-escalan alrededor de su centro: no crecen al acercar el mapa */
  nodeTransform(node: MapNode): string | null {
    const k = this.zoom().k;
    return k === NO_ZOOM.k ? null : `translate(${node.x} ${node.y}) scale(${1 / k}) translate(${-node.x} ${-node.y})`;
  }

  /** Posición horizontal (CSS) en el recuadro de un punto del lienzo, con el zoom aplicado */
  anchorX(x: number): string {
    const zoom = this.zoom();
    return `calc(50cqw + ${zoom.x + zoom.k * x - this.width / 2} * var(--oscris-map-scale))`;
  }

  /** Posición vertical (CSS) en el recuadro de un punto del lienzo, con el zoom aplicado; `lift` sube el punto (el radio del nodo) */
  anchorY(y: number, lift = 0): string {
    const zoom = this.zoom();
    return `calc(50cqh + ${zoom.y + zoom.k * y - lift - this.height / 2} * var(--oscris-map-scale))`;
  }

  zoomIn(): void {
    this.zoomBy(BUTTON_ZOOM);
  }

  zoomOut(): void {
    this.zoomBy(1 / BUTTON_ZOOM);
  }

  resetZoom(): void {
    this.zoom.set(NO_ZOOM);
  }

  onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'touch') {
      this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.touches.size >= 2) {
        // Un segundo dedo convierte el gesto en pellizco: ya no es un toque ni un arrastre de un dedo
        this.drag = null;
        this.dragged = true;
        this.pinch = this.pinchState();
        return;
      }
    }
    this.dragged = false;
    // Se puede arrastrar con cualquier zoom distinto de la vista inicial (también alejado, en el eje que no cabe)
    if (event.button === 0 && this.zoom().k !== NO_ZOOM.k) {
      this.drag = { x: event.clientX, y: event.clientY };
    }
  }

  onPointerMove(event: PointerEvent): void {
    const box = this.canvas()?.nativeElement.getBoundingClientRect();
    if (event.pointerType === 'touch' && this.touches.has(event.pointerId)) {
      this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.pinch && box) {
        this.pinchMove(box);
        return;
      }
    }
    if (!this.drag || !box) {
      return;
    }
    // El bit menos significativo de `buttons` es el botón principal: si no está pulsado, el arrastre ha terminado
    if (event.buttons % 2 === 0) {
      this.drag = null;
      return;
    }
    const dx = event.clientX - this.drag.x;
    const dy = event.clientY - this.drag.y;
    if (!this.dragged && Math.hypot(dx, dy) < DRAG_THRESHOLD) {
      return;
    }
    this.dragged = true;
    const area = visibleArea(box.width, box.height, MAP_WIDTH, MAP_HEIGHT);
    this.zoom.set(panBy(this.zoom(), dx / area.scale, dy / area.scale, area, MAP_WIDTH, MAP_HEIGHT));
    this.drag = { x: event.clientX, y: event.clientY };
  }

  onPointerUp(event?: PointerEvent): void {
    this.drag = null;
    if (event?.pointerType === 'touch') {
      this.touches.delete(event.pointerId);
      this.pinch = this.touches.size >= 2 ? this.pinchState() : null;
      // Si queda un dedo, sigue arrastrando desde donde está (sin salto)
      const [remaining] = [...this.touches.values()];
      if (remaining && this.zoom().k !== NO_ZOOM.k) {
        this.drag = { ...remaining };
      }
    }
  }

  /** Distancia y punto medio entre los dos primeros dedos */
  private pinchState(): { distance: number, x: number, y: number } {
    const [a, b] = [...this.touches.values()];
    return { distance: Math.hypot(b.x - a.x, b.y - a.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  /** Pellizco: el zoom sigue a la distancia entre los dedos y el mapa a su punto medio */
  private pinchMove(box: DOMRect): void {
    const previous = this.pinch;
    const current = this.pinchState();
    const area = visibleArea(box.width, box.height, MAP_WIDTH, MAP_HEIGHT);
    const moved = panBy(this.zoom(), (current.x - previous.x) / area.scale, (current.y - previous.y) / area.scale, area, MAP_WIDTH, MAP_HEIGHT);
    const point = toMapPoint(current.x - box.left - box.width / 2, current.y - box.top - box.height / 2, area, MAP_WIDTH, MAP_HEIGHT);
    this.zoom.set(zoomAt(moved, current.distance / previous.distance, point.x, point.y, area, MAP_WIDTH, MAP_HEIGHT));
    this.pinch = current;
  }

  /** Cambia el zoom por `factor` alrededor de un punto de la pantalla (por defecto, el centro del mapa) */
  private zoomBy(factor: number, clientX?: number, clientY?: number): void {
    const box = this.canvas()?.nativeElement.getBoundingClientRect();
    if (!box) {
      return;
    }
    const area = visibleArea(box.width, box.height, MAP_WIDTH, MAP_HEIGHT);
    const point = clientX === undefined || clientY === undefined
      ? { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 }
      : toMapPoint(clientX - box.left - box.width / 2, clientY - box.top - box.height / 2, area, MAP_WIDTH, MAP_HEIGHT);
    this.zoom.set(zoomAt(this.zoom(), factor, point.x, point.y, area, MAP_WIDTH, MAP_HEIGHT));
  }
}
