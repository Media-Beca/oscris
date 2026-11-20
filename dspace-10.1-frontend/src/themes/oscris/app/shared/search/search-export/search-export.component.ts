import {
  AsyncPipe,
  DOCUMENT,
} from '@angular/common';
import {
  Component,
  inject,
  Input,
  OnChanges,
  OnInit,
  signal,
  SimpleChanges,
} from '@angular/core';
import { NotificationsService } from '@dspace/core/notification-system/notifications.service';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import {
  TranslateModule,
  TranslateService,
} from '@ngx-translate/core';
import { Observable } from 'rxjs';
import {
  map,
  switchMap,
} from 'rxjs/operators';

import { BtnDisabledDirective } from '../../../../../../app/shared/btn-disabled.directive';
import { SearchExportCsvComponent } from '../../../../../../app/shared/search/search-export-csv/search-export-csv.component';
import { CitationExportService } from './citation-export.service';
import {
  CitationSource,
  toBibtex,
  toRis,
} from './citation-formats';

type CitationFormat = 'ris' | 'bibtex';

const FILES: Record<CitationFormat, { extension: string, mime: string, build: (items: CitationSource[]) => string }> = {
  ris: { extension: 'ris', mime: 'application/x-research-info-systems', build: toRis },
  bibtex: { extension: 'bib', mime: 'application/x-bibtex', build: toBibtex },
};

/**
 * Botón desplegable "Exportar" de las búsquedas. Reúne la exportación a CSV de DSpace (proceso del servidor, solo
 * administradores: la lógica es la del componente base) y la descarga de RIS y BibTeX, que se generan en el navegador
 * con los resultados de la búsqueda. El límite de ítems y su aviso valen para los tres formatos.
 */
@Component({
  selector: 'ds-oscris-search-export',
  templateUrl: './search-export.component.html',
  imports: [
    AsyncPipe,
    BtnDisabledDirective,
    NgbDropdownModule,
    TranslateModule,
  ],
})
export class OscrisSearchExportComponent extends SearchExportCsvComponent implements OnInit, OnChanges {

  /** Ofrecer CSV (solo se muestra además si quien navega es administrador y el servidor lo permite) */
  @Input() showCsv = false;

  /** Ofrecer RIS y BibTeX (solo tienen sentido para documentos) */
  @Input() citations = false;

  /** Máximo de ítems exportados cuando el total lo supera; si no lo supera, null */
  exportLimit$: Observable<number | null>;

  /** Se está generando un archivo RIS o BibTeX */
  readonly exporting = signal(false);

  private readonly citationExport = inject(CitationExportService);
  private readonly toasts = inject(NotificationsService);
  private readonly translations = inject(TranslateService);
  private readonly document = inject(DOCUMENT);

  ngOnInit(): void {
    super.ngOnInit();
    this.exportLimit$ = this.limitIfExceeded();
  }

  ngOnChanges(changes: SimpleChanges): void {
    super.ngOnChanges(changes);
    if (changes.total) {
      this.exportLimit$ = this.limitIfExceeded();
    }
  }

  /** Descarga los resultados (hasta el límite) en el formato pedido */
  download(format: CitationFormat): void {
    if (this.exporting()) {
      return;
    }
    this.exporting.set(true);
    this.citationExport.limit().pipe(
      switchMap((limit) => this.citationExport.items(this.searchConfig, limit)),
    ).subscribe({
      next: (items) => {
        this.exporting.set(false);
        if (items.length === 0) {
          this.toasts.warning(this.translations.get('oscris.search.export.empty'));
          return;
        }
        const file = FILES[format];
        const blob = new Blob([file.build(items)], { type: `${file.mime};charset=utf-8` });
        this.save(blob, `oscris-documents-${new Date().toISOString().slice(0, 10)}.${file.extension}`);
      },
      error: () => {
        this.exporting.set(false);
        this.toasts.error(this.translations.get('oscris.search.export.error'));
      },
    });
  }

  private limitIfExceeded(): Observable<number | null> {
    return this.citationExport.limit().pipe(map((limit) => this.total > limit ? limit : null));
  }

  private save(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const link = this.document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }
}
