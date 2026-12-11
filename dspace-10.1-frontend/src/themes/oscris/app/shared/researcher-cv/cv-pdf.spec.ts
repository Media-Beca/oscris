import { jsPDF } from 'jspdf';

import {
  CvData,
  cvFileName,
  formatPublication,
  pdfSafe,
  renderCvPdf,
} from './cv-pdf';

const labels = {
  title: 'Currículum de investigación', profile: 'Perfil', keywords: 'Palabras clave', affiliations: 'Afiliaciones',
  identifiers: 'Identificadores', indicators: 'Indicadores', documents: 'Documentos en OSCRIS', openAccess: 'Acceso abierto',
  subscription: 'Por suscripción', publications: 'Publicaciones', truncated: 'Se incluyen 2 de 3.', footer: 'Generado por OSCRIS',
  page: 'Página', noDate: 's. f.', outputSource: 'OpenAlex', affiliationsSource: 'Fechas: ORCID',
  motto: 'Un currículum. Estándares abiertos. Infinitas posibilidades.', openAccessTag: 'Acceso abierto',
  ocvNote: 'Este currículum sigue el estándar OSCRIS OCV.',
};

const data = (publications = 2): CvData => ({
  name: 'Jeanette Martina Chaljub Hasbún',
  jobTitle: 'Profesora',
  affiliations: [
    { name: 'Instituto Tecnológico de Santo Domingo', role: 'Coordinadora Académica', period: '2020 – actualidad' },
    { name: 'Pontificia Universidad Católica Madre y Maestra', role: null, period: '2014 – 2017' },
  ],
  orcid: '0000-0002-3778-9039',
  scholarUrl: 'https://scholar.google.com/citations?user=Lx3bgJgAAAAJ',
  profileUrl: 'https://oscris.oscaribbean.org/handle/123456789/2648',
  email: null,
  description: 'Investigadora en educación.',
  keywords: ['Educación', 'Aprendizaje activo'],
  documentsCount: 19,
  output: { open: 18, subscription: 3, from: 2015, to: 2026 },
  publications: Array.from({ length: publications }, (_, i) => ({
    title: `El b-learning y la clase invertida ${i + 1}`,
    year: 2024 - i,
    authors: ['Jeanette Martina Chaljub Hasbún', 'Otra Autora'],
    source: 'Cuaderno de Pedagogía Universitaria',
    doi: '10.29197/cpu.v14i28.327',
    openAccess: i === 0,
  })),
  publicationsTotal: publications,
  generatedAt: new Date(2026, 11, 11),
  labels,
});

/** Texto del PDF sin comprimir (jsPDF no comprime por defecto) */
const pdfText = (doc: jsPDF) => doc.output();

describe('cv-pdf', () => {
  it('should replace typographic characters and drop the ones that standard fonts cannot draw', () => {
    expect(pdfSafe('“Coral” — reef’s…')).toBe('"Coral" - reef\'s...');
    expect(pdfSafe('OCV · lema')).toBe('OCV · lema');
    expect(pdfSafe('Educación\n  y   ñandú')).toBe('Educación y ñandú');
    expect(pdfSafe('研究 Study')).toBe('Study');
  });

  it('should format a reference with authors, year, title, source and DOI link', () => {
    expect(formatPublication({ title: 'A title.', year: 2020, authors: ['A', 'B'], source: 'Journal', doi: 'https://doi.org/10.1/x' }, 's. f.'))
      .toBe('A; B (2020). A title. Journal. https://doi.org/10.1/x');
    expect(formatPublication({ title: 'Untitled', year: null, authors: [], source: null, doi: null }, 's. f.'))
      .toBe('(s. f.). Untitled.');
    const many = formatPublication({ title: 'T', year: 2020, authors: ['1', '2', '3', '4', '5', '6', '7'], source: null, doi: null }, '');
    expect(many).toContain('6; et al. (2020)');
  });

  it('should include the profile data, indicators and publications', () => {
    const text = pdfText(renderCvPdf(jsPDF, data()));

    expect(text).toContain('Jeanette Martina Chaljub Hasbún');
    expect(text).toContain('ORCID: https://orcid.org/0000-0002-3778-9039');
    expect(text).toContain('Documentos en OSCRIS: 19');
    expect(text).toContain('(2020 - actualidad) Tj');
    expect(text).toContain('Coordinadora Acad');
    expect(text).toContain('Fechas: ORCID');
    // Marca y lema de OCV, nota con enlace a la especificación, acceso abierto marcado solo donde corresponde
    expect(text).toContain('(OSCRIS OCV) Tj');
    expect(text).toContain('Open Curriculum Vitae');
    expect(text).toContain('OCV · Un currículum. Estándares abiertos. Infinitas posibilidades.');
    expect(text).toContain('/URI (https://github.com/Media-Beca/oscris/blob/main/docs/ocv/README.md)');
    expect(text.match(/\[Acceso abierto\]/g)?.length).toBe(1);
    // jsPDF escapa los paréntesis del texto
    expect(text).toContain('PUBLICACIONES \\(2\\)');
    expect(text).toContain('Generado por OSCRIS');
    expect(text).toContain('Página 1/1');
  });

  it('should add pages for long publication lists and number them', () => {
    const doc = renderCvPdf(jsPDF, data(80));

    expect(doc.getNumberOfPages()).toBeGreaterThan(2);
    expect(pdfText(doc)).toContain(`gina ${doc.getNumberOfPages()}/${doc.getNumberOfPages()}`);
  });

  it('should build a file name without accents', () => {
    expect(cvFileName('Jeanette Chaljub Hasbún')).toBe('CV-Jeanette-Chaljub-Hasbun.pdf');
    expect(cvFileName('研究')).toBe('CV-OSCRIS.pdf');
  });
});
