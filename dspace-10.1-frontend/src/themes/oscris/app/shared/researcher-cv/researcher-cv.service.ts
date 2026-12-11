import { DOCUMENT } from '@angular/common';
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
import { OscrisOpenAccessService } from '../document-metrics/open-access.service';
import {
  CvAffiliation,
  CvData,
  cvFileName,
  CvLabels,
  CvPublication,
  renderCvPdf,
} from './cv-pdf';
import {
  buildOcv,
  OCV_VERSION,
  ocvFileName,
  OcvInput,
  serializeOcv,
} from './ocv';

/** Formatos de descarga: PDF para leer e imprimir; OCV (JSON-LD) para que lo lean otros sistemas */
export type CvFormat = 'pdf' | 'ocv';

/** Datos reunidos para generar cualquiera de los dos formatos */
interface Collected {
  publications: CvPublication[];
  total: number;
  affiliations: Affiliation[] | null;
  output: CvData['output'];
}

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
 * Genera y descarga el CV de un investigador (OSCRIS OCV — Open Curriculum Vitae) con los datos de su ficha, su
 * trayectoria y sus publicaciones en OSCRIS: en PDF o en JSON-LD (ver ocv.ts y docs/ocv/README.md).
 * Quién puede descargarlo lo decide el botón (OscrisCvDownloadButtonComponent).
 */
@Injectable({ providedIn: 'root' })
export class OscrisResearcherCvService {

  private readonly searchService = inject(SearchService);
  private readonly nameService = inject(DSONameService);
  private readonly translate = inject(TranslateService);
  private readonly authorOutput = inject(OscrisAuthorOutputService);
  private readonly affiliationsService = inject(OscrisAffiliationsService);
  private readonly openAccess = inject(OscrisOpenAccessService);
  private readonly document = inject(DOCUMENT);

  /** Arma el CV en el formato pedido y lo descarga en el navegador */
  async download(person: CvPersonInput, format: CvFormat = 'pdf'): Promise<void> {
    if (format === 'ocv') {
      const collected = await this.collect(person);
      const document = buildOcv(this.ocvInput(person, collected));
      this.save(new Blob([serializeOcv(document)], { type: 'application/ld+json' }), ocvFileName(person.name));
      return;
    }
    const [collected, { jsPDF }] = await Promise.all([this.collect(person), import('jspdf')]);
    renderCvPdf(jsPDF, this.cvData(person, collected)).save(cvFileName(person.name));
  }

  /** Reúne publicaciones (con su acceso abierto), indicadores y trayectoria */
  private async collect(person: CvPersonInput): Promise<Collected> {
    const [{ items, total }, output, affiliations] = await Promise.all([
      firstValueFrom(this.publications(person.item.uuid)),
      firstValueFrom(this.authorOutput.byYear$(person.openalexId).pipe(timeout(8000), catchError(() => of(null)))),
      firstValueFrom(this.affiliationsService.byPerson$(person.orcid, person.openalexId).pipe(timeout(8000), catchError(() => of(null)))),
    ]);
    const access = await Promise.all(items.map((pub) => firstValueFrom(
      this.openAccess.isOpen$(pub.openalexId).pipe(timeout(10000), catchError(() => of(null))),
    )));
    return {
      publications: items.map((pub, i) => ({ ...pub, openAccess: access[i] })),
      total,
      affiliations,
      output: output?.length ? {
        open: output.reduce((sum, d) => sum + d.open, 0),
        subscription: output.reduce((sum, d) => sum + d.subscription, 0),
        from: output[0].year,
        to: output[output.length - 1].year,
      } : null,
    };
  }

  private cvData(person: CvPersonInput, collected: Collected): CvData {
    const shown = collected.publications.length;
    return {
      name: person.name,
      jobTitle: person.jobTitle,
      affiliations: this.cvAffiliations(collected.affiliations, person.affiliationNames),
      orcid: person.orcid,
      scholarUrl: person.scholarUrl,
      profileUrl: person.profileUrl,
      email: person.email,
      description: person.description,
      keywords: person.keywords,
      documentsCount: person.documentsCount,
      output: collected.output,
      publications: collected.publications,
      publicationsTotal: Math.max(collected.total, shown),
      generatedAt: new Date(),
      labels: this.labels(shown, collected.total, collected.affiliations?.[0]?.source ?? null),
    };
  }

  private ocvInput(person: CvPersonInput, collected: Collected): OcvInput {
    const affiliations = collected.affiliations?.length
      ? collected.affiliations
      : unique(person.affiliationNames).map((name) => ({ name, role: null, start: null, end: null, current: false }));
    return {
      name: person.name,
      givenName: person.item.firstMetadataValue('person.givenName') ?? null,
      familyName: person.item.firstMetadataValue('person.familyName') ?? null,
      jobTitle: person.jobTitle,
      description: person.description,
      keywords: person.keywords,
      email: person.email,
      orcid: person.orcid,
      scholarId: person.scholarUrl?.match(/user=([\w-]{12})/)?.[1] ?? null,
      openalexId: person.openalexId,
      profileUrl: person.profileUrl,
      affiliations,
      affiliationsSource: collected.affiliations?.length ? collected.affiliations[0].source : (affiliations.length ? 'oscris' : null),
      works: collected.publications.map((pub) => ({
        title: pub.title,
        year: pub.year,
        authors: pub.authors,
        source: pub.source,
        doi: pub.doi,
        openalexId: pub.openalexId ?? null,
        openAccess: pub.openAccess ?? null,
        url: pub.url ?? null,
      })),
      worksTotal: Math.max(collected.total, collected.publications.length),
      documentsCount: person.documentsCount,
      output: collected.output,
      generatedAt: new Date(),
      language: this.translate.currentLang || 'es',
    };
  }

  private save(blob: Blob, fileName: string): void {
    const view = this.document.defaultView;
    const url = view.URL.createObjectURL(blob);
    const link = this.document.createElement('a');
    link.href = url;
    link.download = fileName;
    this.document.body.appendChild(link);
    link.click();
    link.remove();
    view.setTimeout(() => view.URL.revokeObjectURL(url), 1000);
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
      openalexId: dso.firstMetadataValue('dc.identifier.openalex')?.match(/W\d+/)?.[0] ?? null,
      url: dso.firstMetadataValue('dc.identifier.uri') ?? null,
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
      motto: this.translate.instant('oscris.ocv.motto'),
      openAccessTag: this.translate.instant('oscris.person.output.open'),
      ocvNote: t('pdf.ocv-note', { version: OCV_VERSION }),
    };
  }
}

function unique(values: (string | null | undefined)[]): string[] {
  return Array.from(new Set(values.map((v) => v?.trim()).filter((v): v is string => !!v)));
}
