import { DOCUMENT } from '@angular/common';
import {
  Component,
  inject,
  signal,
} from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';

import {
  CitationData,
  CitationFormat,
  formatCitation,
} from './citation-formats';

const FORMATS: { id: CitationFormat; label: string; extension?: string; mime?: string }[] = [
  { id: 'apa', label: 'APA' },
  { id: 'mla', label: 'MLA' },
  { id: 'bibtex', label: 'BibTeX', extension: 'bib', mime: 'application/x-bibtex' },
  { id: 'ris', label: 'RIS', extension: 'ris', mime: 'application/x-research-info-systems' },
];

/**
 * Ventana "Cómo citar": la cita del documento en APA, MLA, BibTeX o RIS, para copiarla o descargarla.
 */
@Component({
  selector: 'ds-oscris-cite-modal',
  templateUrl: './cite-modal.component.html',
  styleUrls: ['./cite-modal.component.scss'],
  imports: [
    TranslateModule,
  ],
})
export class OscrisCiteModalComponent {

  /** Lo asigna quien abre la ventana */
  data: CitationData;

  readonly formats = FORMATS;
  readonly selected = signal(FORMATS[0]);
  readonly copied = signal(false);

  readonly activeModal = inject(NgbActiveModal);
  private readonly document = inject(DOCUMENT);

  get citation(): string {
    return formatCitation(this.data, this.selected().id);
  }

  select(format: typeof FORMATS[number]): void {
    this.selected.set(format);
    this.copied.set(false);
  }

  copy(): void {
    this.document.defaultView?.navigator.clipboard?.writeText(this.citation)
      .then(() => this.copied.set(true))
      .catch(() => this.copied.set(false));
  }

  download(): void {
    const { extension, mime } = this.selected();
    const url = URL.createObjectURL(new Blob([this.citation], { type: mime }));
    const link = this.document.createElement('a');
    link.href = url;
    link.download = `citation.${extension}`;
    link.click();
    URL.revokeObjectURL(url);
  }
}
