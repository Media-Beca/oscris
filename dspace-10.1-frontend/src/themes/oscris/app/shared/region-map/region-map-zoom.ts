/**
 * Zoom y desplazamiento del mapa. El SVG se ajusta con "slice": cubre todo el recuadro y recorta lo que sobra, así que una
 * unidad del lienzo mide `scale` píxeles y solo se ve una parte (`area`) del lienzo. El zoom es una traslación y una
 * escala aplicadas al contenido del mapa (en unidades del lienzo): un punto (x, y) pasa a (zoom.x + zoom.k * x, ...).
 */
export interface MapZoom {
  k: number;
  x: number;
  y: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;
export const NO_ZOOM: MapZoom = { k: MIN_ZOOM, x: 0, y: 0 };

/** Parte del lienzo que se ve en el recuadro, en unidades del lienzo, y píxeles por unidad */
export interface MapArea {
  scale: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Zona del lienzo (de `mapWidth` x `mapHeight`) que se ve en un recuadro de `boxWidth` x `boxHeight` píxeles */
export function visibleArea(boxWidth: number, boxHeight: number, mapWidth: number, mapHeight: number): MapArea {
  const scale = Math.max(boxWidth / mapWidth, boxHeight / mapHeight);
  const halfWidth = boxWidth / scale / 2;
  const halfHeight = boxHeight / scale / 2;
  return {
    scale,
    left: mapWidth / 2 - halfWidth,
    right: mapWidth / 2 + halfWidth,
    top: mapHeight / 2 - halfHeight,
    bottom: mapHeight / 2 + halfHeight,
  };
}

/** Evita que se vea fuera del mapa: el contenido ampliado tiene que seguir cubriendo toda la zona visible */
export function clampZoom(zoom: MapZoom, area: MapArea, mapWidth: number, mapHeight: number): MapZoom {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom.k));
  if (k === MIN_ZOOM) {
    return NO_ZOOM;
  }
  return {
    k,
    x: Math.min(area.left, Math.max(area.right - mapWidth * k, zoom.x)),
    y: Math.min(area.top, Math.max(area.bottom - mapHeight * k, zoom.y)),
  };
}

/** Multiplica el zoom por `factor` dejando fijo el punto (px, py) del lienzo (el que está bajo el cursor) */
export function zoomAt(zoom: MapZoom, factor: number, px: number, py: number, area: MapArea, mapWidth: number, mapHeight: number): MapZoom {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom.k * factor));
  // Punto del mapa (sin zoom) que hay bajo (px, py) y dónde tiene que quedar con el nuevo zoom
  const worldX = (px - zoom.x) / zoom.k;
  const worldY = (py - zoom.y) / zoom.k;
  return clampZoom({ k, x: px - worldX * k, y: py - worldY * k }, area, mapWidth, mapHeight);
}

/** Desplaza el mapa `dx`, `dy` unidades del lienzo */
export function panBy(zoom: MapZoom, dx: number, dy: number, area: MapArea, mapWidth: number, mapHeight: number): MapZoom {
  return clampZoom({ k: zoom.k, x: zoom.x + dx, y: zoom.y + dy }, area, mapWidth, mapHeight);
}

/** Punto del lienzo (unidades) bajo un punto del recuadro (píxeles desde su centro) */
export function toMapPoint(offsetX: number, offsetY: number, area: MapArea, mapWidth: number, mapHeight: number): { x: number, y: number } {
  return { x: offsetX / area.scale + mapWidth / 2, y: offsetY / area.scale + mapHeight / 2 };
}
