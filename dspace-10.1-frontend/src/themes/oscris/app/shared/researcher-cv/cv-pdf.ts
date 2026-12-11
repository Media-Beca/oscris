import type { jsPDF } from 'jspdf';

import {
  OCV_SPEC_URL,
  OCV_VERSION,
} from './ocv';

/** Una publicación del CV */
export interface CvPublication {
  title: string;
  year: number | null;
  authors: string[];
  source: string | null;
  doi: string | null;
  /** dc.identifier.openalex de la obra ("W123"), si consta */
  openalexId?: string | null;
  /** true acceso abierto, false por suscripción, null o ausente si no se sabe */
  openAccess?: boolean | null;
  /** Ficha del documento en OSCRIS */
  url?: string | null;
}

/** Una etapa de la trayectoria institucional, con el periodo ya formateado ("2020 – actualidad") o vacío */
export interface CvAffiliation {
  name: string;
  role: string | null;
  period: string;
}

/** Textos del CV, ya traducidos al idioma de la interfaz */
export interface CvLabels {
  title: string;
  profile: string;
  keywords: string;
  affiliations: string;
  identifiers: string;
  indicators: string;
  documents: string;
  openAccess: string;
  subscription: string;
  publications: string;
  /** "Se muestran las {{shown}} más recientes de {{total}}", ya con los números */
  truncated: string;
  footer: string;
  page: string;
  noDate: string;
  outputSource: string;
  /** Nota de la fuente de las fechas de la trayectoria ("Fuente: ORCID"), vacía si no hay fechas */
  affiliationsSource: string;
  /** Lema de OCV en el idioma de la interfaz */
  motto: string;
  /** Etiqueta que se añade a las publicaciones de acceso abierto ("Acceso abierto") */
  openAccessTag: string;
  /** Nota final sobre el estándar OCV y su versión legible por máquinas */
  ocvNote: string;
}

export interface CvData {
  name: string;
  jobTitle: string | null;
  /** Trayectoria institucional, las vigentes primero */
  affiliations: CvAffiliation[];
  orcid: string | null;
  scholarUrl: string | null;
  profileUrl: string;
  email: string | null;
  description: string | null;
  keywords: string[];
  documentsCount: number;
  /** Totales de OpenAlex (acceso abierto / por suscripción), si se pudieron consultar */
  output: { open: number, subscription: number, from: number, to: number } | null;
  publications: CvPublication[];
  /** Total de publicaciones en OSCRIS (puede ser mayor que las incluidas) */
  publicationsTotal: number;
  generatedAt: Date;
  labels: CvLabels;
}

const PAGE = { width: 210, height: 297, margin: 18 };
const TEAL: [number, number, number] = [5, 153, 148];
const INK: [number, number, number] = [15, 23, 42];
const MUTED: [number, number, number] = [71, 85, 105];
const LINE = 0.4;

/**
 * Las fuentes estándar del PDF solo cubren Latin-1: se cambian las comillas y rayas tipográficas por sus equivalentes
 * y los caracteres que no tienen representación (alfabetos no latinos) se quitan en lo posible.
 */
export function pdfSafe(text: string | null | undefined): string {
  return (text ?? '')
    .replace(/[‘’‚′]/g, '\'')
    .replace(/[“”„″]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/…/g, '...')
    .replace(/•/g, '-')
    .replace(/[\s  -​ ]+/g, ' ')
    .normalize('NFC')
    .replace(/[^ -ÿ]/g, (char) => char.normalize('NFKD').replace(/[^ -ÿ]/g, ''))
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** Referencia de una publicación: Autores (Año). Título. Fuente. DOI [Acceso abierto] */
export function formatPublication(pub: CvPublication, noDate: string, openAccessTag = ''): string {
  const authors = pub.authors.length > 6 ? `${pub.authors.slice(0, 6).join('; ')}; et al.` : pub.authors.join('; ');
  const parts = [
    authors ? `${authors} (${pub.year ?? noDate}).` : `(${pub.year ?? noDate}).`,
    `${pub.title.replace(/\.$/, '')}.`,
  ];
  if (pub.source) {
    parts.push(`${pub.source.replace(/\.$/, '')}.`);
  }
  if (pub.doi) {
    parts.push(`https://doi.org/${pub.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')}`);
  }
  if (pub.openAccess && openAccessTag) {
    parts.push(`[${openAccessTag}]`);
  }
  return parts.join(' ');
}

/**
 * Compone el CV en un documento A4. Recibe el constructor de jsPDF para que la librería se cargue solo al descargar.
 */
export function renderCvPdf(JsPdf: typeof jsPDF, data: CvData): jsPDF {
  const doc = new JsPdf({ unit: 'mm', format: 'a4' });
  const { labels } = data;
  const width = PAGE.width - 2 * PAGE.margin;
  const bottom = PAGE.height - PAGE.margin - 8;
  let y = PAGE.margin;

  const ensure = (height: number) => {
    if (y + height > bottom) {
      doc.addPage();
      y = PAGE.margin;
    }
  };
  const write = (text: string, options: { size?: number, bold?: boolean, color?: [number, number, number], indent?: number, gap?: number } = {}) => {
    const { size = 10, bold = false, color = INK, indent = 0, gap = 1.5 } = options;
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const lineHeight = size * 0.3528 * 1.3;
    for (const line of doc.splitTextToSize(pdfSafe(text), width - indent) as string[]) {
      ensure(lineHeight);
      doc.text(line, PAGE.margin + indent, y + lineHeight * 0.75);
      y += lineHeight;
    }
    y += gap;
  };
  const section = (title: string) => {
    ensure(14);
    y += 3;
    write(title.toUpperCase(), { size: 10, bold: true, color: TEAL, gap: 1 });
    doc.setDrawColor(...TEAL);
    doc.setLineWidth(LINE);
    doc.line(PAGE.margin, y, PAGE.margin + width, y);
    y += 3;
  };

  // Cabecera: franja con la marca OCV
  doc.setFillColor(...TEAL);
  doc.rect(0, 0, PAGE.width, 11, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text('OSCRIS OCV', PAGE.margin, 7);
  doc.setFont('helvetica', 'normal');
  doc.text(' ·  Open Curriculum Vitae', PAGE.margin + doc.getTextWidth('OSCRIS OCV'), 7);
  doc.setFontSize(8);
  doc.text(`v${OCV_VERSION}`, PAGE.width - PAGE.margin, 7, { align: 'right' });
  y += 8;
  write(data.name, { size: 20, bold: true, gap: 1 });
  const subtitle = [data.jobTitle, data.affiliations[0]?.name].filter(Boolean).join(', ');
  if (subtitle) {
    write(subtitle, { size: 11, color: MUTED, gap: 1 });
  }
  write(labels.title, { size: 9, color: TEAL, gap: 3 });

  // Identificadores y contacto
  const identifiers = [
    data.orcid ? `ORCID: https://orcid.org/${data.orcid}` : null,
    data.scholarUrl ? `Google Scholar: ${data.scholarUrl}` : null,
    data.email ? `${data.email}` : null,
    `OSCRIS: ${data.profileUrl}`,
  ].filter(Boolean) as string[];
  section(labels.identifiers);
  identifiers.forEach((line) => write(line, { size: 9.5, gap: 0.5 }));

  if (data.description) {
    section(labels.profile);
    write(data.description, { size: 10 });
  }

  if (data.affiliations.length) {
    section(labels.affiliations);
    const periodWidth = data.affiliations.some((a) => a.period) ? 34 : 0;
    data.affiliations.forEach((affiliation) => {
      if (periodWidth) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        ensure(5);
        doc.setTextColor(...TEAL);
        doc.text(pdfSafe(affiliation.period), PAGE.margin, y + 3.5);
      }
      write(affiliation.name, { size: 10, bold: true, indent: periodWidth, gap: affiliation.role ? 0 : 1.5 });
      if (affiliation.role) {
        write(affiliation.role, { size: 9, color: MUTED, indent: periodWidth, gap: 1.5 });
      }
    });
    if (labels.affiliationsSource) {
      write(labels.affiliationsSource, { size: 8, color: MUTED });
    }
  }

  if (data.keywords.length) {
    section(labels.keywords);
    write(data.keywords.join(' - '), { size: 10 });
  }

  section(labels.indicators);
  write(`${labels.documents}: ${data.documentsCount}`, { size: 10, gap: 0.5 });
  if (data.output) {
    write(`${labels.openAccess}: ${data.output.open}  |  ${labels.subscription}: ${data.output.subscription}  (${data.output.from}-${data.output.to}, ${labels.outputSource})`,
      { size: 10, gap: 0.5 });
  }

  if (data.publications.length) {
    section(`${labels.publications} (${data.publicationsTotal})`);
    if (data.publications.length < data.publicationsTotal) {
      write(labels.truncated, { size: 8.5, color: MUTED });
    }
    data.publications.forEach((pub, index) => {
      const number = `${index + 1}.`;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      ensure(5);
      doc.setTextColor(...TEAL);
      doc.text(number, PAGE.margin, y + 3.5);
      write(formatPublication(pub, labels.noDate, labels.openAccessTag), { size: 9.5, indent: 8, gap: 1.8 });
    });
  }

  // Nota sobre el estándar, con enlace a la especificación
  if (labels.ocvNote) {
    ensure(16);
    y += 4;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(PAGE.margin, y, PAGE.margin + width, y);
    y += 3;
    write(labels.ocvNote, { size: 8, color: MUTED, gap: 0.5 });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...TEAL);
    ensure(4);
    doc.textWithLink(OCV_SPEC_URL, PAGE.margin, y + 2.8, { url: OCV_SPEC_URL });
    y += 5;
  }

  // Pie en todas las páginas
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(PAGE.margin, PAGE.height - PAGE.margin + 2, PAGE.width - PAGE.margin, PAGE.height - PAGE.margin + 2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(pdfSafe(labels.footer), PAGE.margin, PAGE.height - PAGE.margin + 6);
    doc.text(pdfSafe(`${labels.page} ${page}/${pages}`), PAGE.width - PAGE.margin, PAGE.height - PAGE.margin + 6, { align: 'right' });
    if (labels.motto) {
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(...TEAL);
      doc.text(pdfSafe(`OCV · ${labels.motto}`), PAGE.margin, PAGE.height - PAGE.margin + 10);
    }
  }
  return doc;
}

/** Nombre del archivo: CV-Nombre-Apellido.pdf sin acentos ni signos */
export function cvFileName(name: string): string {
  const slug = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `CV-${slug || 'OSCRIS'}.pdf`;
}
