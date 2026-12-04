import {
  apaCitation,
  bibtexCitation,
  CitationData,
  mlaCitation,
  risCitation,
  splitName,
} from './citation-formats';

const article: CitationData = {
  type: 'Journal Article',
  title: 'Coral reefs & climate',
  authors: ['Ana María Pérez', 'Jean-Paul de la Cruz', 'John Smith'],
  date: '2024-03-05',
  source: 'Caribbean Journal',
  publisher: 'Some Press',
  doi: '10.1234/abc',
  url: 'https://doi.org/10.1234/abc',
  language: 'en',
};

describe('citation formats', () => {
  it('should split names keeping particles and suffixes with the family name', () => {
    expect(splitName('Jean-Paul de la Cruz')).toEqual({ family: 'de la Cruz', given: 'Jean-Paul' });
    expect(splitName('Martin Luther King Jr.')).toEqual({ family: 'King Jr.', given: 'Martin Luther' });
    expect(splitName('Pérez García, Juan')).toEqual({ family: 'Pérez García', given: 'Juan' });
    expect(splitName('UNESCO')).toEqual({ family: 'UNESCO', given: '' });
  });

  it('should format APA', () => {
    expect(apaCitation(article)).toBe(
      'Pérez, A. M., de la Cruz, J.-P., & Smith, J. (2024). Coral reefs & climate. Caribbean Journal. https://doi.org/10.1234/abc',
    );
  });

  it('should format APA without authors or date', () => {
    expect(apaCitation({ ...article, authors: [], date: '', source: '', url: '' })).toBe('Coral reefs & climate. (n.d.).');
  });

  it('should shorten more than twenty authors in APA', () => {
    const authors = Array.from({ length: 25 }, (_, index) => `A Author${index + 1}`);
    const citation = apaCitation({ ...article, authors });
    expect(citation).toContain('Author19, A., . . . Author25, A.');
    expect(citation).not.toContain('Author20,');
  });

  it('should format MLA', () => {
    expect(mlaCitation(article)).toBe(
      'Pérez, Ana María, et al. "Coral reefs & climate." Caribbean Journal, 2024, https://doi.org/10.1234/abc.',
    );
    expect(mlaCitation({ ...article, authors: ['Ana Pérez', 'John Smith'] }))
      .toContain('Pérez, Ana, and John Smith.');
  });

  it('should format BibTeX escaping special characters', () => {
    const citation = bibtexCitation(article);
    expect(citation).toContain('@article{perez2024coral,');
    expect(citation).toContain('title = {Coral reefs \\& climate}');
    expect(citation).toContain('author = {Pérez, Ana María and de la Cruz, Jean-Paul and Smith, John}');
    expect(citation).toContain('journal = {Caribbean Journal}');
    expect(citation).toContain('doi = {10.1234/abc}');
  });

  it('should format RIS', () => {
    const lines = risCitation(article).split('\n');
    expect(lines[0]).toBe('TY  - JOUR');
    expect(lines).toContain('AU  - de la Cruz, Jean-Paul');
    expect(lines).toContain('DA  - 2024/03/05');
    expect(lines[lines.length - 1]).toBe('ER  - ');
  });
});
