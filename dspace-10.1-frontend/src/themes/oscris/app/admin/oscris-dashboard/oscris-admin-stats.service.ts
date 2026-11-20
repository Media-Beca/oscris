import { Injectable } from '@angular/core';
import { SiteDataService } from '@dspace/core/data/site-data.service';
import { EPersonDataService } from '@dspace/core/eperson/eperson-data.service';
import { getFirstCompletedRemoteData } from '@dspace/core/shared/operators';
import { UsageReportDataService } from '@dspace/core/statistics/usage-report-data.service';
import {
  Observable,
  of,
} from 'rxjs';
import {
  catchError,
  map,
  switchMap,
} from 'rxjs/operators';

/** Valor de un informe de uso: etiqueta (mes, país, ciudad…) y número de visitas */
export interface UsageCount {
  label: string;
  count: number;
}

/** Informes de uso del sitio que expone el backend de DSpace */
export type SiteUsageReport = 'TotalVisits' | 'TotalVisitsPerMonth' | 'TopCountries' | 'TopCities';

/**
 * Datos de solo lectura para el panel de administración: informes de uso del sitio y número de cuentas de usuario.
 * Todo sale de la API REST existente de DSpace (informes `usagereports` y `eperson/epersons`); no hay datos de ejemplo.
 */
@Injectable({ providedIn: 'root' })
export class OscrisAdminStatsService {

  constructor(
    protected siteService: SiteDataService,
    protected usageReportService: UsageReportDataService,
    protected epersonService: EPersonDataService,
  ) {
  }

  /** Puntos de un informe de uso del sitio, o una lista vacía si el informe no está disponible */
  siteUsage(report: SiteUsageReport): Observable<UsageCount[]> {
    return this.siteService.find().pipe(
      switchMap((site) => this.usageReportService.getStatistic(site.id, report)),
      map((usage) => (usage.points ?? []).map((point) => ({
        label: point.label,
        count: this.views(point),
      }))),
      catchError(() => of([] as UsageCount[])),
    );
  }

  /** Visitas totales del sitio, o null si el informe no está disponible */
  totalVisits(): Observable<number | null> {
    return this.siteUsage('TotalVisits').pipe(
      map((points) => points.length ? points.reduce((sum, point) => sum + point.count, 0) : null),
    );
  }

  /** Número de cuentas de usuario (solo lo permite la API a administradores), o null si no se puede leer */
  accounts(): Observable<number | null> {
    // Una búsqueda por metadatos con texto vacío lista todas las cuentas, como el registro de usuarios
    return this.epersonService.searchByScope('metadata', '', { currentPage: 1, elementsPerPage: 1 }).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => rd.hasSucceeded ? rd.payload.totalElements : null),
      catchError(() => of(null)),
    );
  }

  /** El modelo del frontend declara `values` como lista, pero la API devuelve un objeto `{ views: n }` */
  protected views(point: { values: unknown }): number {
    const values = point.values as { views?: number } | undefined;
    return typeof values?.views === 'number' ? values.views : 0;
  }
}

/** Documentos mínimos del periodo anterior para que un porcentaje de crecimiento signifique algo */
export const MIN_GROWTH_BASE = 10;

/**
 * Crecimiento porcentual del último valor respecto al anterior, o null si no se puede calcular.
 * Con una base pequeña (p. ej. de 1 a 4 documentos) el porcentaje engaña, así que se exige `minBase` en el valor anterior.
 */
export function growthPercent(counts: number[], minBase = MIN_GROWTH_BASE): number | null {
  if (counts.length < 2) {
    return null;
  }
  const previous = counts[counts.length - 2];
  const last = counts[counts.length - 1];
  return previous >= minBase && previous > 0 ? Math.round(((last - previous) / previous) * 1000) / 10 : null;
}

const ENGLISH_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** Año y mes (0-11) de una etiqueta de mes del backend ("April 2026"), o null si no se reconoce */
export function parseMonth(label: string): { year: number, month: number } | null {
  const match = /^([A-Za-z]+)\s+(\d{4})$/.exec(label.trim());
  const month = match ? ENGLISH_MONTHS.indexOf(match[1].toLowerCase()) : -1;
  return match && month >= 0 ? { year: parseInt(match[2], 10), month } : null;
}

/** Posición de un mes en el calendario, para compararlo con otro (año * 12 + mes) */
function monthIndex(year: number, month: number): number {
  return year * 12 + month;
}

/**
 * Los meses (con etiqueta del backend) que caen dentro de un rango de fechas "AAAA-MM-DD" (extremos incluidos, a nivel
 * de mes: los informes de uso son mensuales). Un extremo vacío no limita ese lado.
 */
export function filterMonths<T extends { label: string }>(months: T[], from: string, to: string): T[] {
  const fromDate = /^(\d{4})-(\d{2})/.exec(from);
  const toDate = /^(\d{4})-(\d{2})/.exec(to);
  const start = fromDate ? monthIndex(+fromDate[1], +fromDate[2] - 1) : -Infinity;
  const end = toDate ? monthIndex(+toDate[1], +toDate[2] - 1) : Infinity;
  return months.filter((entry) => {
    const parsed = parseMonth(entry.label);
    if (!parsed) {
      return false;
    }
    const index = monthIndex(parsed.year, parsed.month);
    return index >= start && index <= end;
  });
}

/**
 * Etiqueta corta de un mes a partir del texto del backend ("April 2026") en el idioma de la interfaz ("abr 2026").
 * Sin año (`withYear` falso) queda solo el mes, para pantallas estrechas. Si el texto no se reconoce se devuelve tal cual.
 */
export function monthLabel(label: string, locale: string, withYear = true): string {
  const parsed = parseMonth(label);
  if (!parsed) {
    return label;
  }
  const date = new Date(Date.UTC(parsed.year, parsed.month, 1, 12));
  return new Intl.DateTimeFormat(locale, { month: 'short', ...(withYear ? { year: 'numeric' as const } : {}), timeZone: 'UTC' }).format(date);
}
