import { RegionLinksService } from '../../region-map/region-links.service';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** `location.comm:<comunidad>` o `location.comm:<comunidad> AND (<lo que escribe el usuario>)` */
const SHARED_QUERY = new RegExp(String.raw`^\s*location\.comm:(${UUID})(?:\s+AND\s+\((.*)\))?\s*$`, 'is');

/** Búsqueda de documentos compartidos con otro país: la comunidad de ese país y el texto que el usuario añade encima */
export interface SharedQuery {
  /** UUID de la comunidad del otro país */
  community: string;
  /** Texto que ha escrito el usuario para acotar los documentos compartidos (vacío si no ha escrito nada) */
  rest: string;
}

/**
 * Reconoce la consulta que genera el mapa al pulsar la línea entre dos países. Devuelve null si la consulta es otra cosa
 * (cualquier texto normal del usuario).
 */
export function parseSharedQuery(query: string | null | undefined): SharedQuery | null {
  const match = query ? SHARED_QUERY.exec(query) : null;
  return match ? { community: match[1].toLowerCase(), rest: (match[2] ?? '').trim() } : null;
}

/** Une el filtro de documentos compartidos con el texto escrito por el usuario (el filtro no se pierde al buscar) */
export function composeSharedQuery(community: string, rest: string | null | undefined): string {
  const text = (rest ?? '').trim();
  const base = RegionLinksService.sharedQuery(community);
  return text ? `${base} AND (${text})` : base;
}
