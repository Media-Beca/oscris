import {
  SortDirection,
  SortOptions,
} from '@dspace/core/cache/models/sort-options.model';

import {
  curateSortOptions,
  hasSearchText,
  pickBrowseSort,
  SORT_CITATIONS,
  SORT_WORKS,
} from './search.component';

const sort = (field: string, direction = SortDirection.DESC) => new SortOptions(field, direction);
const labels = (list: SortOptions[]) => list.map((o) => `${o.field} ${o.direction}`);

// Lo que ofrece hoy el backend en cada configuración
const publication = [sort('score'), sort('dc.title', SortDirection.ASC), sort('dc.date.issued'), sort('dc.date.accessioned')];
const person = [sort('score'), sort('person.familyName', SortDirection.ASC), sort('person.givenName', SortDirection.ASC),
  sort('person.birthDate'), sort('dc.date.accessioned')];
const orgunit = [sort('score'), sort('organization.legalName', SortDirection.ASC), sort('organization.address.addressCountry', SortDirection.ASC),
  sort('organization.address.addressLocality', SortDirection.ASC), sort('organization.foundingDate'), sort('dc.date.accessioned')];

describe('sort options (orden cienciométrico)', () => {
  it('should only consider real text as a search', () => {
    expect(hasSearchText('coral')).toBeTrue();
    expect(hasSearchText('  ')).toBeFalse();
    expect(hasSearchText('*')).toBeFalse();
    expect(hasSearchText(null)).toBeFalse();
  });

  it('should offer documents: newest, oldest, title; relevance only with text', () => {
    expect(labels(curateSortOptions(publication, false))).toEqual(['dc.date.issued DESC', 'dc.date.issued ASC', 'dc.title ASC']);
    expect(labels(curateSortOptions(publication, true))).toEqual(['score DESC', 'dc.date.issued DESC', 'dc.date.issued ASC', 'dc.title ASC']);
  });

  it('should drop the load date, birth date and founding date', () => {
    const all = [...labels(curateSortOptions(person, true)), ...labels(curateSortOptions(orgunit, true))];
    expect(all.some((l) => /accessioned|birthDate|foundingDate/.test(l))).toBeFalse();
    // El nombre de pila está vacío en todos los perfiles: no se ofrece
    expect(labels(curateSortOptions(person, false))).toEqual(['person.familyName ASC']);
    expect(labels(curateSortOptions(orgunit, false))).toEqual([
      'organization.legalName ASC', 'organization.address.addressCountry ASC', 'organization.address.addressLocality ASC',
    ]);
  });

  it('should place citations and works where the scientometric order says once the backend has them', () => {
    expect(labels(curateSortOptions([...publication, sort(SORT_CITATIONS)], false)))
      .toEqual(['dc.date.issued DESC', 'dc.date.issued ASC', `${SORT_CITATIONS} DESC`, 'dc.title ASC']);
    expect(labels(curateSortOptions([...person, sort(SORT_CITATIONS), sort(SORT_WORKS)], false)))
      .toEqual([`${SORT_WORKS} DESC`, `${SORT_CITATIONS} DESC`, 'person.familyName ASC']);
  });

  it('should pick a sensible default without text', () => {
    expect(labels([pickBrowseSort(publication)])).toEqual(['dc.date.issued DESC']);
    expect(labels([pickBrowseSort(person)])).toEqual(['person.familyName ASC']);
    expect(labels([pickBrowseSort(orgunit)])).toEqual(['organization.legalName ASC']);
    expect(labels([pickBrowseSort([...publication, sort(SORT_CITATIONS)])])).toEqual([`${SORT_CITATIONS} DESC`]);
    expect(labels([pickBrowseSort([...person, sort(SORT_WORKS)])])).toEqual([`${SORT_WORKS} DESC`]);
    expect(pickBrowseSort([sort('score')])).toBeUndefined();
  });
});
