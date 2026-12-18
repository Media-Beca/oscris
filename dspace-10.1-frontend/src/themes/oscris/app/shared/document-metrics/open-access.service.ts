import {
  inject,
  Injectable,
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
import { map } from 'rxjs/operators';

const OPENALEX_WORKS = 'https://api.openalex.org/works';
/** Máximo de identificadores por consulta */
const BATCH_SIZE = 50;
/** Espera para juntar en una sola consulta los documentos que se pintan a la vez */
export const BATCH_DELAY = 50;

/** Datos de un documento en OpenAlex */
export interface OscrisWorkInfo {
  open: boolean | null;
  citations: number | null;
}

/**
 * Acceso abierto y número de citas de un documento según OpenAlex. Los documentos de una página se consultan juntos y el
 * resultado se recuerda durante la sesión: sin clave, OpenAlex da un cupo diario por dirección IP.
 * Se usa `fetch` y no HttpClient para que los interceptores de DSpace no envíen el token de sesión a un tercero.
 */
@Injectable({ providedIn: 'root' })
export class OscrisOpenAccessService {

  private readonly _window: NativeWindowRef = inject(NativeWindowService);
  private readonly cache = new Map<string, AsyncSubject<OscrisWorkInfo | null>>();
  private pending: string[] = [];

  /**
   * Emite true (abierto), false (cerrado) o null si no se sabe (sin identificador o sin respuesta).
   * @param openalexId valor de dc.identifier.openalex ("https://openalex.org/W123" o "W123")
   */
  isOpen$(openalexId: string | null | undefined): Observable<boolean | null> {
    return this.info$(openalexId).pipe(map((info) => info?.open ?? null));
  }

  /** Citas recibidas según OpenAlex, o null si no se sabe */
  citations$(openalexId: string | null | undefined): Observable<number | null> {
    return this.info$(openalexId).pipe(map((info) => info?.citations ?? null));
  }

  info$(openalexId: string | null | undefined): Observable<OscrisWorkInfo | null> {
    const id = openalexId?.match(/W\d+/)?.[0];
    if (!id) {
      return of(null);
    }
    let result = this.cache.get(id);
    if (!result) {
      result = new AsyncSubject<OscrisWorkInfo | null>();
      this.cache.set(id, result);
      if (!this.pending.length) {
        setTimeout(() => this.flush(), BATCH_DELAY);
      }
      this.pending.push(id);
    }
    return result.asObservable();
  }

  private flush(): void {
    const ids = this.pending;
    this.pending = [];
    for (let start = 0; start < ids.length; start += BATCH_SIZE) {
      this.query(ids.slice(start, start + BATCH_SIZE));
    }
  }

  private query(ids: string[]): void {
    const url = `${OPENALEX_WORKS}?filter=openalex_id:${ids.join('|')}&select=id,open_access,cited_by_count&per-page=${BATCH_SIZE}`;
    this._window.nativeWindow.fetch(url, { credentials: 'omit' })
      .then((response: Response) => response.ok ? response.json() : Promise.reject(new Error(`${response.status}`)))
      .then((body: any) => {
        const works = new Map<string, OscrisWorkInfo>((body.results ?? []).map((work: any) => [
          work.id?.match(/W\d+/)?.[0],
          { open: work.open_access?.is_oa ?? null, citations: typeof work.cited_by_count === 'number' ? work.cited_by_count : null },
        ]));
        ids.forEach((id) => this.resolve(id, works.get(id) ?? null));
      })
      .catch(() => ids.forEach((id) => {
        this.resolve(id, null);
        // Se olvida para volver a intentarlo la próxima vez
        this.cache.delete(id);
      }));
  }

  private resolve(id: string, value: OscrisWorkInfo | null): void {
    const result = this.cache.get(id);
    result?.next(value);
    result?.complete();
  }
}

/**
 * Citas guardadas en el propio ítem (oscris.citations, con ceros a la izquierda), o null si no las tiene
 */
export function storedCitations(item: { firstMetadataValue(field: string): string }): number | null {
  const value = item?.firstMetadataValue('oscris.citations');
  return value && /^\d+$/.test(value.trim()) ? parseInt(value, 10) : null;
}
