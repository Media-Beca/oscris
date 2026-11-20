import {
  composeSharedQuery,
  parseSharedQuery,
} from './shared-query';

const HT = 'fad1001e-1560-485a-9f83-b96297d55d85';

describe('shared query', () => {
  it('recognises the query that the map generates', () => {
    expect(parseSharedQuery(`location.comm:${HT}`)).toEqual({ community: HT, rest: '' });
  });

  it('recognises it together with the text typed by the user', () => {
    expect(parseSharedQuery(`location.comm:${HT} AND (health cancer)`)).toEqual({ community: HT, rest: 'health cancer' });
  });

  it('ignores any other query', () => {
    expect(parseSharedQuery(undefined)).toBeNull();
    expect(parseSharedQuery('')).toBeNull();
    expect(parseSharedQuery('health')).toBeNull();
    expect(parseSharedQuery('location.comm:not-a-uuid')).toBeNull();
    expect(parseSharedQuery(`health AND location.comm:${HT}`)).toBeNull();
  });

  it('keeps the shared filter when the user types something and drops the text when it is emptied', () => {
    expect(composeSharedQuery(HT, 'health')).toBe(`location.comm:${HT} AND (health)`);
    expect(composeSharedQuery(HT, '  ')).toBe(`location.comm:${HT}`);
    expect(composeSharedQuery(HT, null)).toBe(`location.comm:${HT}`);
  });

  it('gives back what was composed', () => {
    expect(parseSharedQuery(composeSharedQuery(HT, 'zika virus'))).toEqual({ community: HT, rest: 'zika virus' });
  });
});
