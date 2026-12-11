import { isPlatformBrowser } from '@angular/common';
import {
  inject,
  Injectable,
  PLATFORM_ID,
} from '@angular/core';
import {
  NativeWindowRef,
  NativeWindowService,
} from '@dspace/core/services/window.service';
import {
  from,
  Observable,
  of,
  shareReplay,
} from 'rxjs';

const OPENALEX_WORKS = 'https://api.openalex.org/works';
/** Años que muestra la tarjeta (los más recientes), para que el gráfico se lea en la columna lateral; la vista ampliada los muestra todos */
export const MAX_YEARS = 12;

/** Publicaciones de un año, separadas por tipo de acceso */
export interface AuthorOutputYear {
  year: number;
  open: number;
  subscription: number;
}

/**
 * Publicaciones por año de un investigador según OpenAlex, separadas en acceso abierto y por suscripción.
 * Son dos consultas agrupadas por año (`group_by=publication_year`), sin bajar los documentos uno a uno.
 * Los años intermedios sin publicaciones cuentan como 0 para que la línea temporal sea continua.
 * Solo consulta en el navegador (en SSR no hay datos) y recuerda el resultado durante la sesión.
 * Se usa `fetch` y no HttpClient para que los interceptores de DSpace no envíen el token de sesión a un tercero.
 */
@Injectable({ providedIn: 'root' })
export class OscrisAuthorOutputService {

  private readonly _window: NativeWindowRef = inject(NativeWindowService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly cache = new Map<string, Observable<AuthorOutputYear[] | null>>();

  /**
   * Emite todos los años desde la primera hasta la última publicación, una lista vacía si no tiene ninguna,
   * o null si no se pudo consultar.
   * @param openalexAuthorId valor de dc.identifier.openalex de la persona ("https://openalex.org/A123" o "A123")
   */
  byYear$(openalexAuthorId: string | null | undefined): Observable<AuthorOutputYear[] | null> {
    const id = openalexAuthorId?.match(/A\d+/)?.[0];
    if (!id || !this.isBrowser) {
      return of(null);
    }
    let result = this.cache.get(id);
    if (!result) {
      result = from(this.load(id)).pipe(shareReplay({ bufferSize: 1, refCount: false }));
      this.cache.set(id, result);
    }
    return result;
  }

  private async load(id: string): Promise<AuthorOutputYear[] | null> {
    try {
      const [open, subscription] = await Promise.all([this.countByYear(id, true), this.countByYear(id, false)]);
      return mergeYears(open, subscription);
    } catch {
      // Se olvida para volver a intentarlo la próxima vez
      this.cache.delete(id);
      return null;
    }
  }

  private async countByYear(id: string, isOpen: boolean): Promise<Map<number, number>> {
    const url = `${OPENALEX_WORKS}?filter=author.id:${id},open_access.is_oa:${isOpen}&group_by=publication_year`;
    const response: Response = await this._window.nativeWindow.fetch(url, { credentials: 'omit' });
    if (!response.ok) {
      throw new Error(`${response.status}`);
    }
    const body = await response.json();
    return new Map<number, number>((body.group_by ?? [])
      .map((group: any) => [Number(group.key), Number(group.count)] as [number, number])
      .filter(([year, count]) => Number.isInteger(year) && count > 0));
  }
}

/**
 * Une los dos recuentos en años consecutivos (del primero al último con publicaciones, como mucho los `maxYears` más
 * recientes).
 */
export function mergeYears(open: Map<number, number>, subscription: Map<number, number>, maxYears = Infinity): AuthorOutputYear[] {
  const years = [...open.keys(), ...subscription.keys()];
  if (!years.length) {
    return [];
  }
  const last = Math.max(...years);
  const first = Math.max(Math.min(...years), last - maxYears + 1);
  const result: AuthorOutputYear[] = [];
  for (let year = first; year <= last; year++) {
    result.push({ year, open: open.get(year) ?? 0, subscription: subscription.get(year) ?? 0 });
  }
  return result;
}
