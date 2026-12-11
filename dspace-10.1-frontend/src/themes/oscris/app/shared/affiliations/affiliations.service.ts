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

/** Una etapa de la trayectoria institucional del investigador */
export interface Affiliation {
  name: string;
  /** Cargo o puesto, si consta (solo ORCID) */
  role: string | null;
  start: number | null;
  /** Año de fin; null si sigue vigente o no consta */
  end: number | null;
  /** Vigente: sin fecha de fin en ORCID, o institución actual en OpenAlex */
  current: boolean;
  source: 'orcid' | 'openalex';
  /** Identificador ROR completo (https://ror.org/...), si se conoce */
  ror?: string | null;
  /** Identificador Ringgold, si lo da ORCID */
  ringgold?: string | null;
  /** País ISO 3166-1 alfa-2 */
  country?: string | null;
}

const ORCID_API = 'https://pub.orcid.org/v3.0';
const OPENALEX_AUTHORS = 'https://api.openalex.org/authors';

/**
 * Trayectoria institucional de un investigador con fechas desde-hasta. OSCRIS solo guarda la relación con cada
 * institución, sin fechas, así que se toma de fuentes abiertas:
 *  1. ORCID (empleos que declara el propio investigador: institución, cargo, inicio y fin o "actual");
 *  2. si no hay, OpenAlex (años en que publicó con cada institución; la última conocida cuenta como actual).
 * Solo consulta en el navegador y recuerda el resultado durante la sesión. Usa `fetch` sin credenciales para no
 * enviar el token de sesión de DSpace a terceros.
 */
@Injectable({ providedIn: 'root' })
export class OscrisAffiliationsService {

  private readonly _window: NativeWindowRef = inject(NativeWindowService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly cache = new Map<string, Observable<Affiliation[] | null>>();

  /**
   * Emite las afiliaciones (las vigentes primero, luego de la más reciente a la más antigua), una lista vacía si
   * ninguna fuente tiene datos, o null si no se pudo consultar.
   */
  byPerson$(orcid: string | null | undefined, openalexId: string | null | undefined): Observable<Affiliation[] | null> {
    const orcidId = orcid?.match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/)?.[0] ?? null;
    const authorId = openalexId?.match(/A\d+/)?.[0] ?? null;
    if ((!orcidId && !authorId) || !this.isBrowser) {
      return of(null);
    }
    const key = `${orcidId}|${authorId}`;
    let result = this.cache.get(key);
    if (!result) {
      result = from(this.load(orcidId, authorId)).pipe(shareReplay({ bufferSize: 1, refCount: false }));
      this.cache.set(key, result);
    }
    return result;
  }

  private async load(orcid: string | null, authorId: string | null): Promise<Affiliation[] | null> {
    let failed = false;
    if (orcid) {
      try {
        const fromOrcid = await this.orcid(orcid);
        if (fromOrcid.length) {
          // ORCID suele identificar las instituciones con Ringgold: el ROR se toma de OpenAlex si coinciden nombre y país
          if (authorId) {
            try {
              return sortAffiliations(addRor(fromOrcid, await this.openalex(authorId)));
            } catch {
              // Sin ROR: no impide mostrar la trayectoria
            }
          }
          return sortAffiliations(fromOrcid);
        }
      } catch {
        failed = true;
      }
    }
    if (authorId) {
      try {
        return sortAffiliations(await this.openalex(authorId));
      } catch {
        failed = true;
      }
    }
    return failed ? null : [];
  }

  private async getJson(url: string, headers: Record<string, string> = {}): Promise<any> {
    const response: Response = await this._window.nativeWindow.fetch(url, { credentials: 'omit', headers });
    if (!response.ok) {
      throw new Error(`${response.status}`);
    }
    return response.json();
  }

  private async orcid(orcid: string): Promise<Affiliation[]> {
    const body = await this.getJson(`${ORCID_API}/${orcid}/employments`, { Accept: 'application/json' });
    return parseOrcidEmployments(body);
  }

  private async openalex(authorId: string): Promise<Affiliation[]> {
    const body = await this.getJson(`${OPENALEX_AUTHORS}/${authorId}?select=affiliations,last_known_institutions`);
    return parseOpenAlexAffiliations(body, new Date().getFullYear());
  }
}

/** Empleos de la API pública de ORCID (v3.0, /employments) */
export function parseOrcidEmployments(body: any): Affiliation[] {
  const seen = new Set<string>();
  const result: Affiliation[] = [];
  for (const group of body?.['affiliation-group'] ?? []) {
    for (const summary of group?.summaries ?? []) {
      const s = summary?.['employment-summary'];
      const name = s?.organization?.name?.trim();
      if (!name) {
        continue;
      }
      const role = [s['role-title'], s['department-name']].map((v: string) => v?.trim()).filter(Boolean).join(', ') || null;
      const start = toYear(s['start-date']?.year?.value);
      const end = toYear(s['end-date']?.year?.value);
      const key = `${name}|${role}|${start}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      const disambiguated = s.organization['disambiguated-organization'];
      const sourceId = String(disambiguated?.['disambiguation-source'] ?? '').toUpperCase();
      const orgId = String(disambiguated?.['disambiguated-organization-identifier'] ?? '').trim() || null;
      result.push({
        name, role, start, end, current: !s['end-date'], source: 'orcid',
        ror: sourceId === 'ROR' && orgId ? normalizeRor(orgId) : null,
        ringgold: sourceId === 'RINGGOLD' ? orgId : null,
        country: s.organization.address?.country ?? null,
      });
    }
  }
  return result;
}

/** Afiliaciones de un autor de OpenAlex: del primer al último año con publicaciones en cada institución */
export function parseOpenAlexAffiliations(body: any, currentYear: number): Affiliation[] {
  const lastKnown = new Set<string>((body?.last_known_institutions ?? []).map((i: any) => i?.id).filter(Boolean));
  return (body?.affiliations ?? [])
    .filter((a: any) => a?.institution?.display_name && a?.years?.length)
    .map((a: any) => {
      const years: number[] = a.years.map(Number).filter(Number.isInteger);
      const start = Math.min(...years);
      const last = Math.max(...years);
      const current = lastKnown.has(a.institution.id) && last >= currentYear - 1;
      return {
        name: a.institution.display_name, role: null, start, end: current ? null : last, current, source: 'openalex' as const,
        ror: a.institution.ror ? normalizeRor(a.institution.ror) : null,
        ringgold: null,
        country: a.institution.country_code ?? null,
      };
    });
}

/** Nombre comparable: sin acentos, signos ni mayúsculas */
function comparableName(name: string): string {
  return name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Añade a las afiliaciones de ORCID sin ROR el de la institución de OpenAlex con el mismo país y el mismo nombre
 * (o un nombre que empiece igual, p. ej. "... Madre y Maestra - Campus Santo Domingo"). Si hay varias candidatas no
 * se asigna ninguna, para no inventar.
 */
export function addRor(orcidList: Affiliation[], openalexList: Affiliation[]): Affiliation[] {
  return orcidList.map((a) => {
    if (a.ror || !a.country) {
      return a;
    }
    const name = comparableName(a.name);
    const candidates = openalexList.filter((o) => {
      if (!o.ror || o.country !== a.country) {
        return false;
      }
      const other = comparableName(o.name);
      return other === name || name.startsWith(`${other} `) || other.startsWith(`${name} `);
    });
    const rors = Array.from(new Set(candidates.map((c) => c.ror)));
    return rors.length === 1 ? { ...a, ror: rors[0] } : a;
  });
}

function normalizeRor(value: string): string {
  const id = value.trim().replace(/^https?:\/\/ror\.org\//i, '');
  return `https://ror.org/${id}`;
}

/** Vigentes primero; después de la más reciente a la más antigua */
export function sortAffiliations(list: Affiliation[]): Affiliation[] {
  const endKey = (a: Affiliation) => a.current ? Number.MAX_SAFE_INTEGER : (a.end ?? a.start ?? 0);
  return [...list].sort((a, b) => endKey(b) - endKey(a) || (b.start ?? 0) - (a.start ?? 0) || a.name.localeCompare(b.name));
}

/** "2020 – actualidad", "2017 – 2020", "2015" o "" (el texto de "actualidad" lo pone quien llama) */
export function formatPeriod(a: Affiliation, present: string): string {
  const end = a.current ? present : a.end;
  if (a.start && end && String(end) !== String(a.start)) {
    return `${a.start} – ${end}`;
  }
  if (a.start) {
    return a.current ? `${a.start} – ${present}` : String(a.start);
  }
  return a.current ? present : (a.end ? String(a.end) : '');
}

function toYear(value: unknown): number | null {
  const year = Number(value);
  return Number.isInteger(year) && year > 1900 ? year : null;
}
