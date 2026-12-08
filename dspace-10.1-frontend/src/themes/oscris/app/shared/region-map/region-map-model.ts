import { FacetCount } from '../oscris-stats.service';
import {
  findRegionCountry,
  REGION_COUNTRIES,
  RegionCountry,
} from './region-countries';
import { CountryLink } from './region-links.service';
import {
  MAP_WIDTH,
  projectCountry,
} from './region-projection';

/** Nodos que muestran su nombre sin necesidad de pasar el cursor (los de más documentos) */
const LABELLED_NODES = 4;
/**
 * Radio mínimo y máximo de los círculos, en unidades del viewBox. El radio crece con la raíz cuadrada del valor (el área es
 * proporcional) desde el mínimo: cuanto más bajo es el mínimo, más se nota la diferencia entre un país grande y uno pequeño.
 */
const MIN_RADIUS = 3;
const MAX_RADIUS = 11;
/** Radio del punto de un país que todavía no tiene instituciones (menor que el mínimo de los demás) */
const EMPTY_RADIUS = 2;
/** Países de fuera de la región que se listan bajo el mapa */
const MAX_OTHER_COUNTRIES = 8;
/** Grosor mínimo y máximo de las líneas entre países, en unidades del viewBox */
const MIN_LINK_WIDTH = 1;
const MAX_LINK_WIDTH = 4;
/** Cuánto se curva una línea: fracción de su longitud */
const LINK_CURVE = 0.16;

export interface MapNode {
  country: RegionCountry;
  /** Valor tal y como está en los metadatos: es el que se usa para filtrar la búsqueda */
  value: string;
  /** Instituciones del país */
  count: number;
  /** Documentos del país (los de su comunidad, incluidos los que comparte con otros): de ellos depende el tamaño del nodo */
  documents: number;
  /** País de la región sin ninguna institución todavía: se dibuja en gris y no abre ninguna búsqueda */
  empty: boolean;
  x: number;
  y: number;
  radius: number;
  labelled: boolean;
  /** La etiqueta va a la izquierda del nodo: en los cercanos al borde derecho para que no se corte y en los que tapan a otro país */
  labelLeft: boolean;
  /** Países con los que comparte documentos */
  connections: number;
}

/** Línea entre dos países que comparten documentos: su grosor crece con el número de documentos en común */
export interface MapLink {
  a: RegionCountry;
  b: RegionCountry;
  /** Documentos que están en los dos países (no se duplican: pertenecen a ambos) */
  count: number;
  /** Trazado curvo, para que las líneas que se cruzan se distingan */
  path: string;
  width: number;
  /** Punto medio de la curva, donde se coloca el aviso */
  x: number;
  y: number;
}

/** Círculo de referencia de la leyenda: cuántos documentos representa y el radio que tendría un nodo con ellos */
export interface MapLegendItem {
  value: number;
  radius: number;
}

export interface MapModel {
  /** Un nodo por cada país de la región: primero los que tienen instituciones (de más a menos) y después los vacíos */
  nodes: MapNode[];
  /** Hay al menos un país con instituciones */
  hasData: boolean;
  /** Intensidad (0 a 1) del relleno de cada país con instituciones, por código numérico */
  intensity: Map<string, number>;
  /** Países con instituciones que quedan fuera del mapa (p. ej. Bélgica) */
  others: FacetCount[];
  /** Documentos compartidos entre países, de más a menos */
  links: MapLink[];
  /** Referencias de tamaño (de mayor a menor) para la leyenda; vacía si el tamaño no sigue a los documentos */
  legend: MapLegendItem[];
}

/** Documentos de un país: los de su comunidad, incluidos los que comparte con otros países */
export interface CountryDocuments {
  /** ISO alfa-2 */
  iso2: string;
  count: number;
}

interface CountryEntry {
  country: RegionCountry;
  value: string;
  /** Instituciones */
  count: number;
  /** Documentos */
  documents: number;
}

/**
 * Modelo del mapa a partir de las instituciones por país (valores del metadato de país) y de los documentos de cada uno.
 * El tamaño del nodo, el orden y la intensidad del color del país dependen de los documentos, no de las instituciones; si
 * no se conoce el recuento de documentos de ningún país, se usan las instituciones. Los 14 países y territorios de la región tienen
 * siempre su nodo: los que aún no tienen instituciones salen pequeños y en gris para que se vea la red completa y se note
 * cuáles faltan por cargar.
 */
export function buildMapModel(values: FacetCount[], countryLinks: CountryLink[] = [], documents: CountryDocuments[] = []): MapModel {
  const documentsOf = new Map(documents.map((entry) => [entry.iso2, entry.count]));
  const bySize = documentsOf.size > 0;
  const size = (entry: { count: number, documents: number }) => bySize ? entry.documents : entry.count;
  const byCountry = new Map<string, CountryEntry>();
  const others: FacetCount[] = [];

  for (const facet of values) {
    const country = findRegionCountry(facet.label);
    if (!country) {
      others.push(facet);
      continue;
    }
    const known = byCountry.get(country.iso2);
    if (known) {
      // El mismo país puede venir escrito de dos formas ("CU" y "Cuba"): se suman
      known.count += facet.count;
    } else {
      byCountry.set(country.iso2, { country, value: facet.label, count: facet.count, documents: documentsOf.get(country.iso2) ?? 0 });
    }
  }

  const withData = [...byCountry.values()].filter((entry) => entry.count > 0).sort((a, b) => size(b) - size(a));
  const top = withData[0] ? size(withData[0]) : 0;
  const max = Math.max(1, top);
  const radiusOf = (value: number) => MIN_RADIUS + (MAX_RADIUS - MIN_RADIUS) * Math.sqrt(value / max);

  const nodeOf = (entry: CountryEntry, index: number, empty: boolean): MapNode => {
    const position = projectCountry(entry.country);
    return {
      ...entry,
      ...position,
      empty,
      radius: empty ? EMPTY_RADIUS : radiusOf(size(entry)),
      labelled: !empty && index < LABELLED_NODES,
      labelLeft: !!entry.country.labelLeft || position.x > MAP_WIDTH * 0.85,
      connections: 0,
    };
  };

  const nodes: MapNode[] = withData.map((entry, index) => nodeOf(entry, index, false));
  const withoutData = REGION_COUNTRIES
    .filter((country) => !withData.some((entry) => entry.country.iso2 === country.iso2))
    .map((country) => ({ country, value: country.name, count: 0, documents: documentsOf.get(country.iso2) ?? 0 }));
  nodes.push(...withoutData.map((entry, index) => nodeOf(entry, index, true)));

  const links = buildLinks(nodes, countryLinks);
  for (const link of links) {
    for (const node of nodes) {
      if (node.country.iso2 === link.a.iso2 || node.country.iso2 === link.b.iso2) {
        node.connections++;
      }
    }
  }

  const intensity = new Map<string, number>();
  for (const node of nodes.filter((item) => !item.empty)) {
    intensity.set(node.country.numeric, 0.25 + 0.5 * (size(node) / max));
  }

  return {
    nodes,
    hasData: withData.length > 0,
    intensity,
    others: others.sort((a, b) => b.count - a.count).slice(0, MAX_OTHER_COUNTRIES),
    links,
    legend: bySize && top > 0 ? legendValues(top).map((value) => ({ value, radius: radiusOf(value) })) : [],
  };
}

/**
 * Valores de la leyenda: el número redondo (1, 2 o 5 por una potencia de diez) que no pasa del mayor y sus décimas y
 * centésimas partes, p. ej. 10.000, 1.000 y 100 para 10.701 documentos.
 */
function legendValues(top: number): number[] {
  const magnitude = 10 ** Math.floor(Math.log10(top));
  const lead = top / magnitude;
  const largest = magnitude * (lead >= 5 ? 5 : lead >= 2 ? 2 : 1);
  return [largest, largest / 10, largest / 100].filter((value) => value >= 1);
}

/** Líneas entre los nodos de los países que comparten documentos (las de países que no están en el mapa se ignoran) */
function buildLinks(nodes: MapNode[], countryLinks: CountryLink[]): MapLink[] {
  const byIso = new Map(nodes.map((node) => [node.country.iso2, node]));
  const valid = countryLinks.filter((link) => link.count > 0 && link.a !== link.b && byIso.has(link.a) && byIso.has(link.b));
  const max = Math.max(1, ...valid.map((link) => link.count));
  return valid
    .map((link): MapLink => {
      const from = byIso.get(link.a);
      const to = byIso.get(link.b);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      // Punto de control a un lado de la recta: el mismo lado para el par (a, b) y para (b, a)
      const cx = (from.x + to.x) / 2 - dy * LINK_CURVE;
      const cy = (from.y + to.y) / 2 + dx * LINK_CURVE;
      return {
        a: from.country,
        b: to.country,
        count: link.count,
        path: `M${from.x.toFixed(1)} ${from.y.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`,
        width: MIN_LINK_WIDTH + (MAX_LINK_WIDTH - MIN_LINK_WIDTH) * Math.sqrt(link.count / max),
        x: 0.25 * from.x + 0.5 * cx + 0.25 * to.x,
        y: 0.25 * from.y + 0.5 * cy + 0.25 * to.y,
      };
    })
    .sort((x, y) => y.count - x.count);
}
