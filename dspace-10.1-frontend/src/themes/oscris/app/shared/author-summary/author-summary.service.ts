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
  AsyncSubject,
  Observable,
  of,
} from 'rxjs';

const OPENALEX_AUTHORS = 'https://api.openalex.org/authors';
/** Autores por consulta (OpenAlex admite hasta 100 valores en un filtro OR) */
const BATCH_SIZE = 50;
/** Espera para juntar en una consulta los perfiles que se pintan a la vez (una página de resultados) */
export const BATCH_DELAY = 50;

/** Resumen de un autor para las tarjetas de los listados */
export interface AuthorSummary {
  hIndex: number | null;
  i10Index: number | null;
  /** Institución más reciente según OpenAlex */
  institution: string | null;
  /** País ISO 3166-1 alfa-2 de esa institución */
  countryCode: string | null;
}

/**
 * Resumen de los autores de una página de resultados (índices h e i10, institución y país actuales) según OpenAlex.
 * Los perfiles que se pintan a la vez se piden en una sola consulta y la respuesta se recuerda durante la sesión.
 * Si OpenAlex devuelve otro identificador (autores fusionados), ese perfil queda sin datos para no mostrar los de otro.
 * Solo en el navegador; `fetch` sin credenciales para no enviar el token de sesión de DSpace a un tercero.
 */
@Injectable({ providedIn: 'root' })
export class OscrisAuthorSummaryService {

  private readonly _window: NativeWindowRef = inject(NativeWindowService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly cache = new Map<string, AsyncSubject<AuthorSummary | null>>();
  private pending: string[] = [];

  /** @param openalexAuthorId dc.identifier.openalex de la persona ("https://openalex.org/A123" o "A123") */
  summary$(openalexAuthorId: string | null | undefined): Observable<AuthorSummary | null> {
    const id = openalexAuthorId?.match(/A\d+/)?.[0];
    if (!id || !this.isBrowser) {
      return of(null);
    }
    let result = this.cache.get(id);
    if (!result) {
      result = new AsyncSubject<AuthorSummary | null>();
      this.cache.set(id, result);
      if (!this.pending.length) {
        this._window.nativeWindow.setTimeout(() => this.flush(), BATCH_DELAY);
      }
      this.pending.push(id);
    }
    return result.asObservable();
  }

  private flush(): void {
    const ids = this.pending;
    this.pending = [];
    for (let start = 0; start < ids.length; start += BATCH_SIZE) {
      void this.query(ids.slice(start, start + BATCH_SIZE));
    }
  }

  private async query(ids: string[]): Promise<void> {
    const url = `${OPENALEX_AUTHORS}?filter=openalex_id:${ids.join('|')}&select=id,summary_stats,last_known_institutions&per-page=${BATCH_SIZE}`;
    try {
      const response: Response = await this._window.nativeWindow.fetch(url, { credentials: 'omit' });
      if (!response.ok) {
        throw new Error(`${response.status}`);
      }
      const body = await response.json();
      const found = new Map<string, AuthorSummary>((body?.results ?? []).map((author: any) => [
        author?.id?.match(/A\d+/)?.[0],
        toSummary(author),
      ]));
      ids.forEach((id) => this.resolve(id, found.get(id) ?? null));
    } catch {
      ids.forEach((id) => {
        this.resolve(id, null);
        this.cache.delete(id);
      });
    }
  }

  private resolve(id: string, value: AuthorSummary | null): void {
    const result = this.cache.get(id);
    result?.next(value);
    result?.complete();
  }
}

export function toSummary(author: any): AuthorSummary {
  const institution = author?.last_known_institutions?.[0];
  const number = (value: unknown) => (Number.isFinite(Number(value)) && value !== null && value !== undefined ? Number(value) : null);
  return {
    hIndex: number(author?.summary_stats?.h_index),
    i10Index: number(author?.summary_stats?.i10_index),
    institution: institution?.display_name ?? null,
    countryCode: institution?.country_code ? String(institution.country_code).toUpperCase() : null,
  };
}
