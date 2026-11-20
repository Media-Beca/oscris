// Genera los contornos de países de Centroamérica y el Caribe que usa el mapa de red regional del tema OSCRIS.
//
// Fuente: Natural Earth (dominio público) a través del paquete npm `world-atlas` (licencia ISC).
// Los datos se recortan al rectángulo de la región y se redondean a 2 decimales (~1 km), de modo que el mapa
// pesa decenas de KB en lugar de cargar el atlas mundial completo (~750 KB).
//
// Uso (las dependencias se instalan aparte, en una carpeta propia, y NO forman parte de la aplicación):
//   mkdir geo-deps && cd geo-deps && npm init -y && npm install --save-exact world-atlas@2.0.2 topojson-client@3.1.0
//   node tools/generate-region-geometry.mjs <ruta a geo-deps> <archivo de salida .ts>
//
// Ejemplo de salida: dspace-10.1-frontend/src/themes/oscris/app/shared/region-map/region-geometry.ts

import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const [, , depsDir, outFile] = process.argv;
if (!depsDir || !outFile) {
  console.error('Uso: node generate-region-geometry.mjs <carpeta con world-atlas y topojson-client> <salida.ts>');
  process.exit(1);
}

const require = createRequire(path.join(path.resolve(depsDir), 'package.json'));
const topojson = require('topojson-client');
const world = JSON.parse(fs.readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8'));

// Rectángulo de la región (grados): del Pacífico mexicano a medio Atlántico y de Panamá a Florida (el mapa es muy panorámico y centra República Dominicana)
const BBOX = { west: -119, east: -22, south: 6, north: 31 };

/** Recorta un anillo contra un semiplano (un lado del rectángulo): una pasada de Sutherland-Hodgman. */
function clipEdge(points, inside, intersect) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const previous = points[(i + points.length - 1) % points.length];
    if (inside(current)) {
      if (!inside(previous)) out.push(intersect(previous, current));
      out.push(current);
    } else if (inside(previous)) {
      out.push(intersect(previous, current));
    }
  }
  return out;
}

/** Recorta un anillo al rectángulo de la región. Devuelve [] si queda fuera. */
function clipRing(ring) {
  let points = ring.slice(0, -1); // se quita el punto de cierre repetido
  const { west, east, south, north } = BBOX;
  const atX = (x) => (a, b) => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
  const atY = (y) => (a, b) => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y];
  points = clipEdge(points, (p) => p[0] >= west, atX(west));
  if (points.length) points = clipEdge(points, (p) => p[0] <= east, atX(east));
  if (points.length) points = clipEdge(points, (p) => p[1] >= south, atY(south));
  if (points.length) points = clipEdge(points, (p) => p[1] <= north, atY(north));
  // Redondeo y eliminación de puntos consecutivos repetidos
  const rounded = [];
  for (const [x, y] of points) {
    const p = [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
    const last = rounded[rounded.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) rounded.push(p);
  }
  if (rounded.length < 3) return [];
  rounded.push(rounded[0]);
  return rounded;
}

const shapes = [];
for (const feature of topojson.feature(world, world.objects.countries).features) {
  const geometry = feature.geometry;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  const kept = [];
  for (const polygon of polygons) {
    const outer = clipRing(polygon[0]);
    if (!outer.length) continue;
    const holes = polygon.slice(1).map(clipRing).filter((ring) => ring.length);
    kept.push([outer, ...holes]);
  }
  if (kept.length) {
    shapes.push({ id: String(feature.id ?? ''), name: feature.properties.name, coordinates: kept });
  }
}
shapes.sort((a, b) => a.name.localeCompare(b.name));

const source = `/* eslint-disable */
// GENERADO por tools/generate-region-geometry.mjs. No editar a mano: se vuelve a generar con ese script.
// Fuente: Natural Earth (dominio público) vía world-atlas 2.0.2 (ISC), recortado a Centroamérica y el Caribe.

export interface RegionShape {
  /** Código numérico ISO 3166-1 del país (tal y como lo da Natural Earth) */
  id: string;
  name: string;
  /** Coordenadas de un MultiPolygon GeoJSON, [longitud, latitud] */
  coordinates: number[][][][];
}

/** Rectángulo (en grados) al que se recortaron los contornos */
export const REGION_BBOX = ${JSON.stringify(BBOX)} as const;

export const REGION_SHAPES: RegionShape[] = ${JSON.stringify(shapes)};
`;
fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
fs.writeFileSync(outFile, source, 'utf8');
console.log(`${shapes.length} países, ${(Buffer.byteLength(source) / 1024).toFixed(0)} KB -> ${outFile}`);
console.log(shapes.map((s) => `${s.id}:${s.name}`).join(', '));
