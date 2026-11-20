import { extractDoi } from '../../doi.util';

/** Lo mínimo que se necesita de un ítem de DSpace para citarlo (lo cumple cualquier DSpaceObject) */
export interface CitationSource {
  firstMetadataValue(keyOrKeys: string | string[]): string;
  allMetadataValues(keyOrKeys: string | string[]): string[];
}

export type CitationKind = 'article' | 'preprint' | 'chapter' | 'book' | 'thesis' | 'report' | 'dataset' | 'conference' | 'other';

export interface Citation {
  kind: CitationKind;
  title: string;
  authors: string[];
  year: string;
  /** Revista, libro o actas donde se publicó */
  container: string;
  publisher: string;
  abstract: string;
  doi: string;
  url: string;
  issn: string;
  keywords: string[];
  language: string;
}

/** Valor que DSpace pone en los metadatos que no tienen valor propio */
const PLACEHOLDER = /^#PLACEHOLDER_PARENT_METADATA_VALUE#$/;

/** Orden importa: "book chapter" debe reconocerse antes que "book" */
const KINDS: [RegExp, CitationKind][] = [
  [/chapter/, 'chapter'],
  [/preprint/, 'preprint'],
  [/thesis|dissertation/, 'thesis'],
  [/conference/, 'conference'],
  [/report/, 'report'],
  [/dataset/, 'dataset'],
  [/book/, 'book'],
  // "Peer Review" (evaluación de un tercero) no es un artículo: solo cuenta "Review" a secas
  [/article|^review$|editorial|letter|erratum|retraction/, 'article'],
];

const RIS_TYPES: Record<CitationKind, string> = {
  article: 'JOUR', preprint: 'UNPB', chapter: 'CHAP', book: 'BOOK', thesis: 'THES',
  report: 'RPRT', dataset: 'DATA', conference: 'CONF', other: 'GEN',
};

const BIBTEX_TYPES: Record<CitationKind, string> = {
  article: 'article', preprint: 'misc', chapter: 'incollection', book: 'book', thesis: 'phdthesis',
  report: 'techreport', dataset: 'misc', conference: 'inproceedings', other: 'misc',
};

function oneLine(text: string): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

export function kindOf(type: string): CitationKind {
  const value = (type ?? '').toLowerCase();
  return KINDS.find(([pattern]) => pattern.test(value))?.[1] ?? 'other';
}

/** Datos de citación de un ítem, a partir de sus metadatos */
export function citationOf(item: CitationSource): Citation {
  const doi = extractDoi(item.firstMetadataValue('dc.identifier.doi')) ?? '';
  const uri = item.allMetadataValues('dc.identifier.uri').find((value) => /^https?:\/\//.test(value)) ?? '';
  return {
    kind: kindOf(item.firstMetadataValue('dc.type')),
    title: oneLine(item.firstMetadataValue('dc.title')),
    authors: item.allMetadataValues('dc.contributor.author').map(oneLine).filter((name) => name && !PLACEHOLDER.test(name)),
    year: item.firstMetadataValue('dc.date.issued')?.match(/\d{4}/)?.[0] ?? '',
    container: oneLine(item.firstMetadataValue(['journal.title', 'dc.relation.ispartof'])),
    publisher: oneLine(item.firstMetadataValue('dc.publisher')),
    abstract: oneLine(item.firstMetadataValue('dc.description.abstract')),
    doi,
    url: uri || (doi ? `https://doi.org/${doi}` : ''),
    issn: oneLine(item.firstMetadataValue(['dc.identifier.issn', 'journal.identifier.issn'])),
    keywords: item.allMetadataValues('dc.subject').map(oneLine).filter(Boolean),
    language: oneLine(item.firstMetadataValue('dc.language.iso')),
  };
}

/** Archivo RIS (Zotero, Mendeley, EndNote...): un registro por ítem, con saltos de línea CRLF como pide el formato */
export function toRis(items: CitationSource[]): string {
  return items.map((item) => {
    const c = citationOf(item);
    const lines: [string, string][] = [
      ['TY', RIS_TYPES[c.kind]],
      ['TI', c.title],
      ...c.authors.map((author): [string, string] => ['AU', author]),
      ['PY', c.year],
      ['AB', c.abstract],
      ['T2', c.container],
      ['PB', c.publisher],
      ['DO', c.doi],
      ['UR', c.url],
      ['SN', c.issn],
      ...c.keywords.map((keyword): [string, string] => ['KW', keyword]),
      ['LA', c.language],
    ];
    return [...lines.filter(([, value]) => value).map(([tag, value]) => `${tag}  - ${value}`), 'ER  - ', ''].join('\r\n');
  }).join('\r\n');
}

/** Escapa los caracteres con significado especial en LaTeX */
export function escapeBibtex(text: string): string {
  return text
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/[&%$#_{}]/g, (char) => `\\${char}`)
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

function ascii(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Apellido del primer autor ("Apellido, Nombre" o "Nombre Apellido") */
function surnameOf(author: string): string {
  return author.includes(',') ? author.split(',')[0] : author.split(' ').pop();
}

/** Clave de cita: apellido del primer autor + año + primera palabra significativa del título */
function citationKey(c: Citation, taken: Set<string>): string {
  const word = ascii(c.title).split(/[^A-Za-z0-9]+/).find((part) => part.length > 3) ?? '';
  const base = ascii(`${c.authors.length ? surnameOf(c.authors[0]) : ''}${c.year}${word}`)
    .replace(/[^A-Za-z0-9]/g, '').toLowerCase() || 'item';
  let key = base;
  for (let n = 0; taken.has(key); n++) {
    key = `${base}${String.fromCharCode(97 + (n % 26))}${n >= 26 ? n : ''}`;
  }
  taken.add(key);
  return key;
}

/** Archivo BibTeX con un registro por ítem */
export function toBibtex(items: CitationSource[]): string {
  const taken = new Set<string>();
  return items.map((item) => {
    const c = citationOf(item);
    const containerField = c.kind === 'article' ? 'journal' : (c.kind === 'chapter' || c.kind === 'conference') ? 'booktitle' : '';
    const publisherField = c.kind === 'thesis' ? 'school' : c.kind === 'report' ? 'institution' : c.kind === 'article' ? '' : 'publisher';
    const fields: [string, string][] = [
      // Doble llave en el título para que BibTeX respete las mayúsculas
      ['title', c.title ? `{${escapeBibtex(c.title)}}` : ''],
      ['author', c.authors.map(escapeBibtex).join(' and ')],
      ['year', c.year],
      [containerField, escapeBibtex(c.container)],
      [publisherField, escapeBibtex(c.publisher)],
      ['issn', c.issn],
      ['doi', c.doi],
      ['url', c.url],
      ['keywords', c.keywords.map(escapeBibtex).join(', ')],
      ['abstract', escapeBibtex(c.abstract)],
      ['language', c.language],
    ];
    const body = fields
      .filter(([name, value]) => name && value)
      .map(([name, value]) => `  ${name} = {${value}}`);
    return `@${BIBTEX_TYPES[c.kind]}{${citationKey(c, taken)},\n${body.join(',\n')}\n}\n`;
  }).join('\n');
}
