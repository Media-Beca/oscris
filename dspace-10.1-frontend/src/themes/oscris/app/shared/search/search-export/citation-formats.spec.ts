import {
  CitationSource,
  escapeBibtex,
  kindOf,
  toBibtex,
  toRis,
} from './citation-formats';

/** Ítem de prueba con los metadatos indicados */
function item(metadata: Record<string, string[]>): CitationSource {
  const values = (keyOrKeys: string | string[]) => [].concat(...[].concat(keyOrKeys).map((key) => metadata[key] ?? []));
  return {
    firstMetadataValue: (keyOrKeys) => values(keyOrKeys)[0] ?? null,
    allMetadataValues: values,
  };
}

const article = item({
  'dc.title': ['Dengue en el Caribe:  una  revisión'],
  'dc.contributor.author': ['Pérez, Ana', 'Rosario Peralta, Rubén', '#PLACEHOLDER_PARENT_METADATA_VALUE#'],
  'dc.date.issued': ['2024-12-01'],
  'dc.type': ['Journal Article'],
  'dc.identifier.doi': ['https://doi.org/10.1234/abc.5'],
  'dc.relation.ispartof': ['Revista & Salud'],
  'dc.subject': ['Dengue', 'Salud pública'],
  'dc.description.abstract': ['Línea uno.\nLínea dos.'],
});

describe('citation formats', () => {
  it('recognises the document type', () => {
    expect(kindOf('Journal Article')).toBe('article');
    expect(kindOf('Book Chapter')).toBe('chapter');
    expect(kindOf('Book')).toBe('book');
    expect(kindOf('Thesis')).toBe('thesis');
    expect(kindOf('Peer Review')).toBe('other');
    expect(kindOf(undefined)).toBe('other');
  });

  describe('RIS', () => {
    const lines = toRis([article]).split('\r\n');

    it('writes one tagged line per value, ending the record with ER', () => {
      expect(lines[0]).toBe('TY  - JOUR');
      expect(lines).toContain('TI  - Dengue en el Caribe: una revisión');
      expect(lines).toContain('AU  - Pérez, Ana');
      expect(lines).toContain('AU  - Rosario Peralta, Rubén');
      expect(lines).toContain('PY  - 2024');
      expect(lines).toContain('T2  - Revista & Salud');
      expect(lines).toContain('DO  - 10.1234/abc.5');
      expect(lines).toContain('KW  - Salud pública');
      expect(lines).toContain('AB  - Línea uno. Línea dos.');
      expect(lines).toContain('ER  - ');
    });

    it('leaves out the placeholder author and the empty fields', () => {
      expect(lines.some((line) => line.includes('PLACEHOLDER'))).toBeFalse();
      expect(lines.some((line) => line.startsWith('PB'))).toBeFalse();
    });

    it('separates the records with a blank line', () => {
      expect(toRis([article, article]).split('\r\n\r\n').length).toBe(2);
    });
  });

  describe('BibTeX', () => {
    const text = toBibtex([article]);

    it('writes an entry with a key made of author, year and first title word', () => {
      expect(text.startsWith('@article{perez2024dengue,')).toBeTrue();
    });

    it('joins the authors with "and" and escapes special characters', () => {
      expect(text).toContain('author = {Pérez, Ana and Rosario Peralta, Rubén}');
      expect(text).toContain('journal = {Revista \\& Salud}');
      expect(text).toContain('doi = {10.1234/abc.5}');
    });

    it('keeps the title capitalisation with double braces', () => {
      expect(text).toContain('title = {{Dengue en el Caribe: una revisión}}');
    });

    it('does not repeat a citation key', () => {
      const keys = toBibtex([article, article]).match(/@article\{([^,]+),/g);
      expect(keys.length).toBe(2);
      expect(keys[0]).not.toBe(keys[1]);
    });
  });

  it('escapes the characters that LaTeX reads as commands', () => {
    expect(escapeBibtex('50% de A_B #1 {x} $y')).toBe('50\\% de A\\_B \\#1 \\{x\\} \\$y');
  });
});
