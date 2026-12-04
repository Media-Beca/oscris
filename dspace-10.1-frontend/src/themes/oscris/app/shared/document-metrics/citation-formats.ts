import { Item } from '@dspace/core/shared/item.model';

import { extractDoi } from '../doi.util';

export type CitationFormat = 'apa' | 'mla' | 'bibtex' | 'ris';

/** Datos de un documento que intervienen en su cita */
export interface CitationData {
  /** Valor de dc.type tal como lo carga OSCRIS ("Journal Article", "Book Chapter"...) */
  type: string;
  title: string;
  authors: string[];
  /** Fecha de publicación (AAAA, AAAA-MM o AAAA-MM-DD) */
  date: string;
  /** Revista o libro que contiene el documento */
  source: string;
  publisher: string;
  doi: string | null;
  url: string;
  language: string;
}

interface PersonName {
  family: string;
  given: string;
}

/** Partículas que forman parte del apellido ("de la Cruz", "van der Berg") */
const PARTICLES = ['de', 'del', 'la', 'las', 'los', 'da', 'das', 'do', 'dos', 'du', 'le', 'van', 'von', 'der', 'den', 'al', 'bin'];
const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i;

/** Quita las etiquetas HTML que a veces traen los títulos (<i>, <sub>...) y los espacios repetidos */
function clean(value: string | null | undefined): string {
  return (value ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

export function citationData(item: Item): CitationData {
  const value = (field: string) => clean(item.firstMetadataValue(field));
  const doi = extractDoi(item.firstMetadataValue('dc.identifier.doi'));
  return {
    type: value('dc.type'),
    title: value('dc.title'),
    authors: item.allMetadataValues('dc.contributor.author').map(clean).filter(Boolean),
    date: value('dc.date.issued'),
    source: value('journal.title') || value('dc.relation.ispartof'),
    publisher: value('dc.publisher'),
    doi,
    url: doi ? `https://doi.org/${doi}` : value('dc.identifier.uri'),
    language: value('dc.language.iso'),
  };
}

/**
 * Separa apellido y nombre. Los metadatos traen "Nombre Apellido", así que se toma como apellido la última palabra
 * (con sus partículas); si el valor ya viene como "Apellido, Nombre" se respeta.
 */
export function splitName(name: string): PersonName {
  if (name.includes(',')) {
    const [family, ...given] = name.split(',');
    return { family: family.trim(), given: given.join(',').trim() };
  }
  const words = name.trim().split(/\s+/);
  const suffix = words.length > 2 && SUFFIX.test(words[words.length - 1]) ? ` ${words.pop()}` : '';
  let start = words.length - 1;
  while (start > 1 && PARTICLES.includes(words[start - 1].toLowerCase())) {
    start--;
  }
  return { family: words.slice(start).join(' ') + suffix, given: words.slice(0, start).join(' ') };
}

/** "Ana María" -> "A. M."; "Jean-Paul" -> "J.-P." */
function initials(given: string): string {
  return given.split(/[\s.]+/).filter(Boolean)
    .map((word) => word.split('-').filter(Boolean).map((part) => `${part.charAt(0).toUpperCase()}.`).join('-'))
    .join(' ');
}

/** Añade el punto final si el texto no termina ya en un signo de puntuación */
function sentence(text: string): string {
  return /[.?!]$/.test(text) ? text : `${text}.`;
}

const year = (data: CitationData) => data.date.match(/\d{4}/)?.[0] ?? '';
const isArticle = (type: string) => ['Journal Article', 'Review', 'Editorial', 'Letter', 'Erratum', 'Retraction'].includes(type);
/** Documentos cuyo título va en cursiva y sin contenedor (en texto plano: sin comillas en MLA) */
const isStandalone = (type: string) => ['Book', 'Thesis', 'Report', 'Dataset'].includes(type);

/** APA 7.ª edición */
export function apaCitation(data: CitationData): string {
  const names = data.authors.map((author) => {
    const { family, given } = splitName(author);
    return given ? `${family}, ${initials(given)}` : family;
  });
  let authors = '';
  if (names.length > 20) {
    authors = `${names.slice(0, 19).join(', ')}, . . . ${names[names.length - 1]}`;
  } else if (names.length > 1) {
    authors = `${names.slice(0, -1).join(', ')}, & ${names[names.length - 1]}`;
  } else if (names.length) {
    authors = names[0];
  }
  const date = `(${year(data) || 'n.d.'}).`;
  const head = authors ? [sentence(authors), date, sentence(data.title)] : [sentence(data.title), date];

  const tail: string[] = [];
  if (data.source) {
    tail.push(sentence(data.type === 'Book Chapter' ? `In ${data.source}` : data.source));
  }
  if (data.publisher && !isArticle(data.type) && data.publisher !== data.source) {
    tail.push(sentence(data.publisher));
  }
  return [...head, ...tail, data.url].filter(Boolean).join(' ');
}

/** MLA 9.ª edición */
export function mlaCitation(data: CitationData): string {
  const [first, second] = data.authors.map(splitName);
  let authors = '';
  if (first) {
    authors = first.given ? `${first.family}, ${first.given}` : first.family;
    if (data.authors.length === 2) {
      authors += `, and ${[second.given, second.family].filter(Boolean).join(' ')}`;
    } else if (data.authors.length > 2) {
      authors += ', et al';
    }
  }
  const title = isStandalone(data.type) ? sentence(data.title) : `"${sentence(data.title)}"`;
  const container = [
    data.source,
    isArticle(data.type) || data.publisher === data.source ? '' : data.publisher,
    year(data),
    data.url,
  ].filter(Boolean).join(', ');
  return [authors && sentence(authors), title, container && sentence(container)].filter(Boolean).join(' ');
}

function escapeBibtex(value: string): string {
  return value.replace(/[{}]/g, '').replace(/([&%#_$])/g, '\\$1');
}

/** Clave de la entrada: apellido, año y primera palabra larga del título, sin acentos */
function bibtexKey(data: CitationData): string {
  const plain = (text: string) => text.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  const family = data.authors.length ? plain(splitName(data.authors[0]).family) : '';
  const word = data.title.split(/\s+/).map(plain).find((candidate) => candidate.length > 3) ?? '';
  return `${family}${year(data)}${word}` || 'document';
}

export function bibtexCitation(data: CitationData): string {
  let entry = 'misc';
  if (isArticle(data.type)) {
    entry = 'article';
  } else if (data.type === 'Book') {
    entry = 'book';
  } else if (data.type === 'Book Chapter') {
    entry = 'incollection';
  } else if (data.type === 'Report') {
    entry = 'techreport';
  }
  const sourceField = { article: 'journal', incollection: 'booktitle' }[entry] ?? 'howpublished';
  const fields: [string, string][] = [
    ['title', escapeBibtex(data.title)],
    ['author', data.authors.map((author) => {
      const { family, given } = splitName(author);
      return escapeBibtex(given ? `${family}, ${given}` : family);
    }).join(' and ')],
    ['year', year(data)],
    [sourceField, escapeBibtex(data.source)],
    [entry === 'techreport' ? 'institution' : 'publisher', escapeBibtex(data.publisher)],
    ['doi', data.doi ?? ''],
    ['url', data.url],
  ];
  const body = fields.filter(([, value]) => value).map(([name, value]) => `  ${name} = {${value}}`).join(',\n');
  return `@${entry}{${bibtexKey(data)},\n${body}\n}`;
}

const RIS_TYPES: Record<string, string> = {
  'Book': 'BOOK',
  'Book Chapter': 'CHAP',
  'Thesis': 'THES',
  'Report': 'RPRT',
  'Dataset': 'DATA',
};

export function risCitation(data: CitationData): string {
  const lines: [string, string][] = [
    ['TY', isArticle(data.type) ? 'JOUR' : RIS_TYPES[data.type] ?? 'GEN'],
    ...data.authors.map((author): [string, string] => {
      const { family, given } = splitName(author);
      return ['AU', given ? `${family}, ${given}` : family];
    }),
    ['TI', data.title],
    ['T2', data.source],
    ['PB', data.publisher],
    ['PY', year(data)],
    ['DA', /^\d{4}-\d{2}-\d{2}/.test(data.date) ? data.date.slice(0, 10).replace(/-/g, '/') : ''],
    ['DO', data.doi ?? ''],
    ['UR', data.url],
    ['LA', data.language],
  ];
  return [...lines.filter(([, value]) => value).map(([tag, value]) => `${tag}  - ${value}`), 'ER  - '].join('\n');
}

export function formatCitation(data: CitationData, format: CitationFormat): string {
  switch (format) {
    case 'apa': return apaCitation(data);
    case 'mla': return mlaCitation(data);
    case 'bibtex': return bibtexCitation(data);
    case 'ris': return risCitation(data);
  }
}
