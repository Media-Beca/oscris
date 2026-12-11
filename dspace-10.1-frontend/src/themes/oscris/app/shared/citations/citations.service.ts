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

const OPENALEX = 'https://api.openalex.org';
/** Años de la columna "reciente", como Google Scholar ("Desde 2021" en 2026) */
export const RECENT_YEARS = 5;
/** Años del gráfico de barras */
export const CHART_YEARS = 8;
/** Obras por página y páginas como máximo (las más citadas primero): 1.000 obras bastan para los índices */
const PER_PAGE = 200;
const MAX_PAGES = 5;

export interface CitationMetrics {
  citations: { total: number, recent: number };
  hIndex: { total: number, recent: number };
  i10Index: { total: number, recent: number };
  /** Primer año de la columna "reciente" */
  since: number;
  /** Citas recibidas por año (los últimos CHART_YEARS, con los años sin citas a 0) */
  byYear: { year: number, count: number }[];
  /** Obras consideradas y total del autor (si el autor tiene más de las consultadas, los índices recientes son aproximados) */
  worksConsidered: number;
  worksTotal: number;
}

/** Índice h: el mayor h tal que h obras tienen al menos h citas */
export function hIndexOf(counts: number[]): number {
  const sorted = [...counts].sort((a, b) => b - a);
  let h = 0;
  while (h < sorted.length && sorted[h] >= h + 1) {
    h++;
  }
  return h;
}

/** Índice i10: obras con al menos 10 citas */
export function i10IndexOf(counts: number[]): number {
  return counts.filter((count) => count >= 10).length;
}

/**
 * Métricas de citas de un investigador según OpenAlex, con la misma definición que el recuadro "Citado por" de Google
 * Scholar: citas, índice h e índice i10 en total y en los últimos RECENT_YEARS años (los recientes se calculan con las
 * citas recibidas en esos años por cada obra), y las citas recibidas por año.
 * No usa datos de Google Scholar (no tiene API y sus condiciones no permiten consultas automáticas).
 * Solo consulta en el navegador y recuerda el resultado durante la sesión. Usa `fetch` sin credenciales.
 */
@Injectable({ providedIn: 'root' })
export class OscrisCitationsService {

  private readonly _window: NativeWindowRef = inject(NativeWindowService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly cache = new Map<string, Observable<CitationMetrics | null>>();

  /** Emite las métricas, o null si no hay identificador, el autor no tiene citas o no se pudo consultar */
  metrics$(openalexAuthorId: string | null | undefined): Observable<CitationMetrics | null> {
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

  private async load(id: string): Promise<CitationMetrics | null> {
    try {
      const author = await this.getJson(`${OPENALEX}/authors/${id}?select=works_count,cited_by_count,summary_stats,counts_by_year`);
      if (!author?.cited_by_count) {
        return null;
      }
      const works: any[] = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        const body = await this.getJson(`${OPENALEX}/works?filter=author.id:${id}&select=id,cited_by_count,counts_by_year`
          + `&sort=cited_by_count:desc&per-page=${PER_PAGE}&page=${page}`);
        works.push(...(body?.results ?? []));
        if ((body?.results?.length ?? 0) < PER_PAGE) {
          break;
        }
      }
      return computeMetrics(author, works, new Date().getFullYear());
    } catch {
      this.cache.delete(id);
      return null;
    }
  }

  private async getJson(url: string): Promise<any> {
    const response: Response = await this._window.nativeWindow.fetch(url, { credentials: 'omit' });
    if (!response.ok) {
      throw new Error(`${response.status}`);
    }
    return response.json();
  }
}

/** Calcula las métricas a partir de la ficha del autor y sus obras de OpenAlex */
export function computeMetrics(author: any, works: any[], currentYear: number): CitationMetrics {
  const since = currentYear - RECENT_YEARS;
  const total = works.map((w) => Number(w?.cited_by_count) || 0);
  const recent = works.map((w) => (w?.counts_by_year ?? [])
    .filter((c: any) => Number(c?.year) >= since)
    .reduce((sum: number, c: any) => sum + (Number(c?.cited_by_count) || 0), 0));
  const authorByYear = new Map<number, number>((author?.counts_by_year ?? [])
    .map((c: any) => [Number(c.year), Number(c.cited_by_count) || 0] as [number, number]));
  const worksTotal = Number(author?.works_count) || works.length;
  const complete = works.length >= worksTotal;
  return {
    citations: {
      total: Number(author?.cited_by_count) || total.reduce((a, b) => a + b, 0),
      recent: Array.from(authorByYear.entries()).filter(([year]) => year >= since).reduce((sum, [, count]) => sum + count, 0),
    },
    // Con todas las obras se calculan; si hay más de las consultadas, los totales vienen de OpenAlex
    hIndex: {
      total: complete ? hIndexOf(total) : (Number(author?.summary_stats?.h_index) || hIndexOf(total)),
      recent: hIndexOf(recent),
    },
    i10Index: {
      total: complete ? i10IndexOf(total) : (Number(author?.summary_stats?.i10_index) || i10IndexOf(total)),
      recent: i10IndexOf(recent),
    },
    since,
    byYear: Array.from({ length: CHART_YEARS }, (_, i) => {
      const year = currentYear - CHART_YEARS + 1 + i;
      return { year, count: authorByYear.get(year) ?? 0 };
    }),
    worksConsidered: works.length,
    worksTotal,
  };
}
