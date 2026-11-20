import {
  buildSuggestQuery,
  suggestTerms,
} from './suggest-query';

describe('suggest query', () => {
  it('suggests from the first letter', () => {
    expect(buildSuggestQuery('u', 'dc.title')).toBe('dc.title:u*');
  });

  it('makes every word a prefix of the field', () => {
    expect(buildSuggestQuery('glob var', 'dc.title')).toBe('dc.title:glob* AND dc.title:var*');
  });

  it('splits on anything that is not a letter or a number, accents included', () => {
    expect(suggestTerms('  Correa-Victoria, José  ')).toEqual(['Correa', 'Victoria', 'José']);
    expect(suggestTerms("O'Brien")).toEqual(['O', 'Brien']);
  });

  it('never lets what was typed act as search syntax', () => {
    const query = buildSuggestQuery('title:"a" OR (b) *', 'dc.title');

    expect(query).toBe('dc.title:title* AND dc.title:a* AND dc.title:OR* AND dc.title:b*');
    expect(query).not.toMatch(/["()]/);
  });

  it('keeps at most five words', () => {
    expect(suggestTerms('a b c d e f g').length).toBe(5);
  });

  it('has nothing to search when there are no letters or numbers', () => {
    expect(buildSuggestQuery('', 'dc.title')).toBeNull();
    expect(buildSuggestQuery('  -*:  ', 'dc.title')).toBeNull();
  });
});
