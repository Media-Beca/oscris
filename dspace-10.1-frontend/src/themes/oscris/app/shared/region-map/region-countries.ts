/**
 * Los 14 países y territorios del Caribe insular que pueden tener un nodo en el mapa de red regional: los 13 estados
 * soberanos y Puerto Rico. Los demás territorios (Guadalupe...) y Centroamérica quedan fuera: sus instituciones salen
 * como "otros países".
 * El valor del metadato `organization.address.addressCountry` es texto libre, así que cada país se reconoce por
 * su nombre en inglés o español, su código ISO de 2 o 3 letras y algunas variantes habituales.
 */
export interface RegionCountry {
  /** Código ISO 3166-1 alfa-2 */
  iso2: string;
  /** Código ISO 3166-1 numérico: coincide con el `id` de los contornos de region-geometry.ts */
  numeric: string;
  /** Nombre en inglés: es el que se usa como valor del metadato y para reconocer el país */
  name: string;
  /** Nombre en español, el que se muestra con la interfaz en español */
  nameEs: string;
  /** La etiqueta del nodo va a su izquierda (p. ej. Haití, para no tapar a República Dominicana) */
  labelLeft?: boolean;
  /** Posición del nodo en el mapa: [longitud, latitud] */
  position: [number, number];
  /** Nombre en español, alfa-3 y variantes, que se suman al nombre en inglés y al código alfa-2 */
  aliases: string[];
}

export const REGION_COUNTRIES: RegionCountry[] = [
  // Grandes Antillas y Bahamas
  { iso2: 'CU', numeric: '192', name: 'Cuba', nameEs: 'Cuba', position: [-79.5, 21.6], aliases: ['cub'] },
  { iso2: 'BS', numeric: '044', name: 'Bahamas', nameEs: 'Bahamas', position: [-77.4, 24.2], aliases: ['the bahamas', 'bhs'] },
  { iso2: 'JM', numeric: '388', name: 'Jamaica', nameEs: 'Jamaica', position: [-77.3, 18.1], aliases: ['jam'] },
  { iso2: 'HT', numeric: '332', name: 'Haiti', nameEs: 'Haití', labelLeft: true, position: [-72.8, 19.0], aliases: ['haiti', 'hti'] },
  { iso2: 'DO', numeric: '214', name: 'Dominican Republic', nameEs: 'República Dominicana', position: [-70.5, 18.9], aliases: ['republica dominicana', 'dominican rep', 'rep dominicana', 'dom'] },
  { iso2: 'PR', numeric: '630', name: 'Puerto Rico', nameEs: 'Puerto Rico', position: [-66.2, 18.2], aliases: ['puerto rico', 'pri'] },
  // Antillas Menores y Trinidad y Tobago
  { iso2: 'AG', numeric: '028', name: 'Antigua and Barbuda', nameEs: 'Antigua y Barbuda', position: [-61.8, 17.1], aliases: ['antigua y barbuda', 'antigua', 'atg'] },
  { iso2: 'KN', numeric: '659', name: 'Saint Kitts and Nevis', nameEs: 'San Cristóbal y Nieves', position: [-62.75, 17.35], aliases: ['san cristobal y nieves', 'st kitts and nevis', 'kna'] },
  { iso2: 'DM', numeric: '212', name: 'Dominica', nameEs: 'Dominica', position: [-61.37, 15.41], aliases: ['dma'] },
  { iso2: 'LC', numeric: '662', name: 'Saint Lucia', nameEs: 'Santa Lucía', position: [-60.98, 13.91], aliases: ['santa lucia', 'st lucia', 'lca'] },
  { iso2: 'VC', numeric: '670', name: 'Saint Vincent and the Grenadines', nameEs: 'San Vicente y las Granadinas', position: [-61.2, 13.25], aliases: ['san vicente y las granadinas', 'st vincent and the grenadines', 'vct'] },
  { iso2: 'GD', numeric: '308', name: 'Grenada', nameEs: 'Granada', position: [-61.68, 12.12], aliases: ['granada', 'grd'] },
  { iso2: 'BB', numeric: '052', name: 'Barbados', nameEs: 'Barbados', position: [-59.55, 13.2], aliases: ['brb'] },
  { iso2: 'TT', numeric: '780', name: 'Trinidad and Tobago', nameEs: 'Trinidad y Tobago', position: [-61.3, 10.5], aliases: ['trinidad y tobago', 'trinidad', 'tto'] },
];

/** Minúsculas, sin acentos ni signos de puntuación y con espacios simples ("Dominican Rep." -> "dominican rep"). */
export function normalizeCountry(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const COUNTRY_INDEX = new Map<string, RegionCountry>();
for (const country of REGION_COUNTRIES) {
  for (const key of [country.name, country.iso2, ...country.aliases]) {
    COUNTRY_INDEX.set(normalizeCountry(key), country);
  }
}

/**
 * Busca el país de la región al que corresponde un valor de metadatos (nombre o código). Devuelve undefined
 * si el país no es de la región, p. ej. "Belgium".
 */
export function findRegionCountry(value: string): RegionCountry | undefined {
  return COUNTRY_INDEX.get(normalizeCountry(value));
}

/** Nombre del país para mostrar: en español con la interfaz en español y en inglés con cualquier otro idioma */
export function countryName(country: Pick<RegionCountry, 'name' | 'nameEs'>, language: string | null | undefined): string {
  return language?.toLowerCase().startsWith('es') ? country.nameEs : country.name;
}
