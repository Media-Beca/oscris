import { extractDoi } from './doi.util';

describe('extractDoi', () => {
  it('returns a bare DOI unchanged', () => {
    expect(extractDoi('10.1371/journal.pone.0056506')).toBe('10.1371/journal.pone.0056506');
  });

  it('strips the "doi:" prefix', () => {
    expect(extractDoi('doi:10.1234/abc.5')).toBe('10.1234/abc.5');
  });

  it('extracts the DOI from a doi.org URL', () => {
    expect(extractDoi('https://doi.org/10.1000/xyz123')).toBe('10.1000/xyz123');
  });

  it('returns null when there is no DOI', () => {
    expect(extractDoi('http://hdl.handle.net/123456789/1146')).toBeNull();
    expect(extractDoi('')).toBeNull();
  });

  it('returns null for null and undefined', () => {
    expect(extractDoi(null)).toBeNull();
    expect(extractDoi(undefined)).toBeNull();
  });
});
