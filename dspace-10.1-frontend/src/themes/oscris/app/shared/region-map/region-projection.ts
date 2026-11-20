import {
  geoMercator,
  geoPath,
} from 'd3-geo';

import { RegionCountry } from './region-countries';
import { REGION_SHAPES } from './region-geometry';

/** Tamaño del lienzo SVG del mapa (unidades del viewBox) */
export const MAP_WIDTH = 1600;
export const MAP_HEIGHT = 400;

/** República Dominicana: el mapa se centra en ella (en grados, [longitud, latitud]) */
const MAP_CENTER: [number, number] = [-70.5, 18.9];
/**
 * Escala de la proyección (unidades del lienzo por radián). El lienzo es muy panorámico (4:1) y el SVG se ajusta con
 * "slice": cubre todo el recuadro y recorta lo que sobra por los lados, siempre alrededor de República Dominicana. Con
 * esta escala, a la altura fija del recuadro caben todos los países de la región con margen (el más lejano del centro,
 * Trinidad y Tobago, queda a ~0,15 rad al sur) y los contornos de region-geometry.ts cubren hasta 48° a cada lado.
 */
const MAP_SCALE = 950;

export interface MapShape {
  /** Código ISO numérico, para enlazarlo con RegionCountry.numeric */
  id: string;
  name: string;
  /** Trazado SVG (atributo d) ya proyectado */
  path: string;
}

/**
 * Proyección Mercator centrada en República Dominicana, con formato panorámico (4:1) para ocupar todo el ancho de la
 * pantalla. Se calcula una sola vez: es independiente de los datos.
 */
const projection = geoMercator().center(MAP_CENTER).scale(MAP_SCALE).translate([MAP_WIDTH / 2, MAP_HEIGHT / 2]);

/** Contornos de todos los países de la región, proyectados a trazados SVG. */
export const MAP_SHAPES: MapShape[] = (() => {
  const path = geoPath(projection);
  return REGION_SHAPES.map((shape) => ({
    id: shape.id,
    name: shape.name,
    path: path({ type: 'MultiPolygon', coordinates: shape.coordinates }) ?? '',
  }));
})();

/** Posición (x, y) del nodo de un país en el lienzo SVG. */
export function projectCountry(country: RegionCountry): { x: number, y: number } {
  const [x, y] = projection(country.position) ?? [0, 0];
  return { x, y };
}
