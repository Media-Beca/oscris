/**
 * Áreas temáticas del encabezado (Salud y Medio ambiente). Cada una reúne varias materias y muestra los documentos que
 * tienen CUALQUIERA de ellas. Los filtros de materia de DSpace se suman con "y" (exigir todas dejaría casi nada), así que
 * se piden en la consulta, sobre el campo exacto de las materias.
 */
export type SubjectAreaId = 'health' | 'environment';

export const SUBJECT_AREAS: Record<SubjectAreaId, readonly string[]> = {
  health: [
    'Public Health, Environmental and Occupational Health',
    'Medicine',
    'Health Professions',
    'Health Information Management',
    'General Health Professions',
    'medical education',
    'nutrition education',
  ],
  environment: [
    'Environmental Science',
    'Ecology',
    'Nature and Landscape Conservation',
    'Global and Planetary Change',
  ],
};

/** Búsqueda de un área y el texto que el usuario escribe encima */
export interface AreaQuery {
  area: SubjectAreaId;
  rest: string;
}

export function areaQuery(area: SubjectAreaId): string {
  return `subject_keyword:(${SUBJECT_AREAS[area].map((subject) => `"${subject}"`).join(' OR ')})`;
}

/** Une el área con lo que escribe el usuario, para que buscar un texto no quite el área */
export function composeAreaQuery(area: SubjectAreaId, rest: string | null | undefined): string {
  const text = (rest ?? '').trim();
  return text ? `${areaQuery(area)} AND (${text})` : areaQuery(area);
}

/** Reconoce la consulta de un área; devuelve null con cualquier otra */
export function parseAreaQuery(query: string | null | undefined): AreaQuery | null {
  const value = (query ?? '').trim();
  for (const area of Object.keys(SUBJECT_AREAS) as SubjectAreaId[]) {
    const base = areaQuery(area);
    if (value === base) {
      return { area, rest: '' };
    }
    if (value.startsWith(`${base} AND (`) && value.endsWith(')')) {
      return { area, rest: value.slice(base.length + ' AND ('.length, -1).trim() };
    }
  }
  return null;
}
