import {
  areaQuery,
  composeAreaQuery,
  parseAreaQuery,
} from './subject-areas';

describe('subject areas', () => {
  it('should ask for any of the subjects of the area', () => {
    expect(areaQuery('environment')).toBe('subject_keyword:("Environmental Science" OR "Ecology" OR '
      + '"Nature and Landscape Conservation" OR "Global and Planetary Change")');
  });

  it('should recognise the area with and without extra text', () => {
    expect(parseAreaQuery(areaQuery('health'))).toEqual({ area: 'health', rest: '' });
    expect(parseAreaQuery(composeAreaQuery('environment', ' coral reef '))).toEqual({ area: 'environment', rest: 'coral reef' });
    expect(composeAreaQuery('health', '  ')).toBe(areaQuery('health'));
  });

  it('should ignore any other query', () => {
    expect(parseAreaQuery(undefined)).toBeNull();
    expect(parseAreaQuery('health')).toBeNull();
    expect(parseAreaQuery('subject_keyword:("Medicine")')).toBeNull();
  });
});
