import {
  SortDirection,
  SortOptions,
} from '@dspace/core/cache/models/sort-options.model';

import {
  hasSearchText,
  pickBrowseSort,
} from './search.component';

const sort = (field: string, direction: SortDirection) => new SortOptions(field, direction);

describe('browse sort (orden sin texto de búsqueda)', () => {
  it('should only consider real text as a search', () => {
    expect(hasSearchText('coral')).toBeTrue();
    expect(hasSearchText('  ')).toBeFalse();
    expect(hasSearchText('*')).toBeFalse();
    expect(hasSearchText(null)).toBeFalse();
    expect(hasSearchText(undefined)).toBeFalse();
  });

  it('should pick the newest first for documents', () => {
    const list = [sort('score', SortDirection.DESC), sort('dc.title', SortDirection.ASC), sort('dc.date.issued', SortDirection.DESC)];
    expect(pickBrowseSort(list)).toEqual(sort('dc.date.issued', SortDirection.DESC));
  });

  it('should pick the last name for people, the name for institutions and the title for projects', () => {
    expect(pickBrowseSort([sort('score', SortDirection.DESC), sort('person.familyName', SortDirection.ASC)]).field).toBe('person.familyName');
    expect(pickBrowseSort([sort('score', SortDirection.DESC), sort('organization.legalName', SortDirection.ASC)]).field).toBe('organization.legalName');
    expect(pickBrowseSort([sort('score', SortDirection.DESC), sort('dc.title', SortDirection.ASC)]).field).toBe('dc.title');
  });

  it('should keep relevance when there is nothing better', () => {
    expect(pickBrowseSort([sort('score', SortDirection.DESC)])).toBeUndefined();
  });
});
