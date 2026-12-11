import {
  inject,
  Injectable,
} from '@angular/core';
import { DSONameService } from '@dspace/core/breadcrumbs/dso-name.service';
import { PaginationComponentOptions } from '@dspace/core/pagination/pagination-component-options.model';
import { DSpaceObject } from '@dspace/core/shared/dspace-object.model';
import { Item } from '@dspace/core/shared/item.model';
import { getFirstCompletedRemoteData } from '@dspace/core/shared/operators';
import { PaginatedSearchOptions } from '@dspace/core/shared/search/models/paginated-search-options.model';
import { SearchFilter } from '@dspace/core/shared/search/models/search-filter.model';
import { SearchResult } from '@dspace/core/shared/search/models/search-result.model';
import { TranslateService } from '@ngx-translate/core';
import {
  catchError,
  firstValueFrom,
  forkJoin,
  map,
  Observable,
  of,
  switchMap,
  timeout,
} from 'rxjs';
import { SearchService } from 'src/app/shared/search/search.service';

import {
  Affiliation,
  formatPeriod,
  OscrisAffiliationsService,
} from '../affiliations/affiliations.service';
import { OscrisAuthorOutputService } from '../author-output/author-output.service';
import {
  CvAffiliation,
  CvData,
  cvFileName,
  CvLabels,
  CvPublication,
  renderCvPdf,
} from './cv-pdf';

/** Publicaciones por página al pedirlas a DSpace */
const PAGE_SIZE = 100;
/** Máximo de publicaciones que entran en el CV (las más recientes) */
export const MAX_PUBLICATIONS = 500;

/** Datos de la ficha que ya calcula la página del investigador */
export interface CvPersonInput {
  item: Item;
  name: string;
  jobTitle: string | null;
  orcid: string | null;
  /** Solo si el perfil tiene su identificador de Google Scholar (no la búsqueda por nombre) */
  scholarUrl: string | null;
  email: string | null;
  description: string | null;
  keywords: string[];
  documentsCount: number;
  openalexId: string | null;
  /** Instituciones del perfil en OSCRIS (sin fechas), por si ORCID y OpenAlex no dan la trayectoria */
  affiliationNames: string[];
  profileUrl: string;
}

/**
 * Genera y descarga el CV en PDF de un investigador con los datos de su ficha y sus publicaciones en OSCRIS.
 * Quién puede descargarlo lo decide el botón (OscrisCvDownloadButtonComponent).
 */
@Injectable({ providedIn: 'root' })
export class OscrisResearcherCvService {

  private readonly searchService = inject(SearchService);
  private readonly nameService = inject(DSONameService);
  private readonly translate = inject(TranslateService);
  private readonly authorOutput = inject(OscrisAuthorOutputService);
  private readonly affiliationsService = inject(OscrisAffiliationsService);

  /** Arma el PDF y lo descarga en el navegador */
  async download(person: CvPersonInput): Promise<void> {
    const [{ items, total }, output, affiliations, { jsPDF }] = await Promise.all([
      firstValueFrom(this.publications(person.item.uuid)),
      firstValueFrom(this.authorOutput.byYear$(person.openalexId).pipe(timeout(8000), catchError(() => of(null)))),
      firstValueFrom(this.affiliationsService.byPerson$(person.orcid, person.openalexId).pipe(timeout(8000), catchError(() => of(null)))),
      import('jspdf'),
    ]);
    const shown = items.length;
    const data: CvData = {
      name: person.name,
      jobTitle: person.jobTitle,
      affiliations: this.cvAffiliations(affiliations, person.affiliationNames),
      orcid: person.orcid,
      scholarUrl: person.scholarUrl,
      profileUrl: person.profileUrl,
      email: person.email,
      description: person.description,
      keywords: person.keywords,
      documentsCount: person.documentsCount,
      output: output?.length ? {
        open: output.reduce((sum, d) => sum + d.open, 0),
        subscription: output.reduce((sum, d) => sum + d.subscription, 0),
        from: output[0].year,
        to: output[output.length - 1].year,
      } : null,
      publications: items,
      publicationsTotal: Math.max(total, shown),
      generatedAt: new Date(),
      labels: this.labels(shown, total, affiliations?.[0]?.source ?? null),
    };
    renderCvPdf(jsPDF, data).save(cvFileName(person.name));
  }

  /** Publicaciones del investigador en OSCRIS, de la más reciente a la más antigua (como mucho MAX_PUBLICATIONS) */
  publications(uuid: string): Observable<{ items: CvPublication[], total: number }> {
    return this.page(uuid, 1).pipe(
      switchMap((first) => {
        const pages = Math.min(Math.ceil(first.total / PAGE_SIZE), Math.ceil(MAX_PUBLICATIONS / PAGE_SIZE));
        const rest = Array.from({ length: Math.max(0, pages - 1) }, (_, i) => this.page(uuid, i + 2));
        return (rest.length ? forkJoin(rest) : of([])).pipe(
          map((others) => ({ items: [first, ...others].flatMap((p) => p.items), total: first.total })),
        );
      }),
      map(({ items, total }) => ({
        items: items
          .map((dso) => this.toPublication(dso))
          .sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.title.localeCompare(b.title))
          .slice(0, MAX_PUBLICATIONS),
        total,
      })),
    );
  }

  private page(uuid: string, currentPage: number): Observable<{ items: DSpaceObject[], total: number }> {
    const options = new PaginatedSearchOptions({
      configuration: 'default-relationships',
      filters: [new SearchFilter('f.isAuthorOfPublication', [uuid], 'equals')],
      pagination: Object.assign(new PaginationComponentOptions(), {
        id: 'oscris-cv-publications',
        pageSize: PAGE_SIZE,
        currentPage,
      }),
    });
    return this.searchService.search(options).pipe(
      getFirstCompletedRemoteData(),
      map((rd) => rd.hasSucceeded
        ? { items: rd.payload.page.map((result: SearchResult<DSpaceObject>) => result.indexableObject), total: rd.payload.totalElements }
        : { items: [], total: 0 }),
      catchError(() => of({ items: [], total: 0 })),
    );
  }

  private toPublication(dso: DSpaceObject): CvPublication {
    const year = Number(dso.firstMetadataValue('dc.date.issued')?.match(/\d{4}/)?.[0]);
    return {
      title: this.nameService.getName(dso),
      year: Number.isInteger(year) ? year : null,
      authors: dso.allMetadataValues('dc.contributor.author'),
      source: dso.firstMetadataValue('journal.title') ?? dso.firstMetadataValue('dc.relation.ispartof') ?? dso.firstMetadataValue('dc.publisher') ?? null,
      doi: dso.firstMetadataValue('dc.identifier.doi') ?? null,
    };
  }

  /** Trayectoria con fechas (ORCID u OpenAlex) o, si no hay, las instituciones de OSCRIS sin fechas */
  private cvAffiliations(list: Affiliation[] | null, fallback: string[]): CvAffiliation[] {
    if (list?.length) {
      const present = this.translate.instant('oscris.person.affiliations.present');
      return list.map((a) => ({ name: a.name, role: a.role, period: formatPeriod(a, present) }));
    }
    return unique(fallback).map((name) => ({ name, role: null, period: '' }));
  }

  private labels(shown: number, total: number, affiliationsSource: 'orcid' | 'openalex' | null): CvLabels {
    const t = (key: string, params?: object) => this.translate.instant(`oscris.cv.${key}`, params);
    const date = new Date().toLocaleDateString(this.translate.currentLang || 'es', { year: 'numeric', month: 'long', day: 'numeric' });
    return {
      title: t('pdf.title'),
      profile: t('pdf.profile'),
      keywords: t('pdf.keywords'),
      affiliations: t('pdf.affiliations'),
      identifiers: t('pdf.identifiers'),
      indicators: t('pdf.indicators'),
      documents: t('pdf.documents'),
      openAccess: this.translate.instant('oscris.person.output.open'),
      subscription: this.translate.instant('oscris.person.output.subscription'),
      publications: t('pdf.publications'),
      truncated: t('pdf.truncated', { shown, total }),
      footer: t('pdf.footer', { date }),
      page: t('pdf.page'),
      noDate: t('pdf.no-date'),
      outputSource: 'OpenAlex',
      affiliationsSource: affiliationsSource ? this.translate.instant(`oscris.person.affiliations.source.${affiliationsSource}`) : '',
    };
  }
}

function unique(values: (string | null | undefined)[]): string[] {
  return Array.from(new Set(values.map((v) => v?.trim()).filter((v): v is string => !!v)));
}
