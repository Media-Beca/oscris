import { buildPaginatedList } from '@dspace/core/data/paginated-list.model';
import { PageInfo } from '@dspace/core/shared/page-info.model';
import { SearchFilterConfig } from '@dspace/core/shared/search/models/search-filter-config.model';
import {
  createFailedRemoteDataObject$,
  createSuccessfulRemoteDataObject$,
} from '@dspace/core/utilities/remote-data.utils';
import {
  firstValueFrom,
  of,
  throwError,
} from 'rxjs';

import {
  OscrisStatsService,
  yearFilter,
} from './oscris-stats.service';

/** Subclase para poder probar los métodos protegidos */
class TestableStatsService extends OscrisStatsService {
  range(values: { label: string, count: number }[]) {
    return this.yearRange(values);
  }
}

describe('OscrisStatsService', () => {
  let searchService: jasmine.SpyObj<any>;
  let searchConfigurationService: jasmine.SpyObj<any>;
  let service: TestableStatsService;

  const pageOf = (totalElements: number, objects: any[] = []) =>
    buildPaginatedList(Object.assign(new PageInfo(), { totalElements, elementsPerPage: 10, currentPage: 1 }),
      objects.map((indexableObject) => ({ indexableObject })));

  beforeEach(() => {
    searchService = jasmine.createSpyObj('SearchService', ['search', 'getFacetValuesFor']);
    searchConfigurationService = jasmine.createSpyObj('SearchConfigurationService', ['getConfig']);
    service = new TestableStatsService(searchService, searchConfigurationService);
  });

  describe('count', () => {
    it('returns the total number of results of a configuration', async () => {
      searchService.search.and.returnValue(createSuccessfulRemoteDataObject$(pageOf(264)));

      expect(await firstValueFrom(service.count('publication'))).toBe(264);
      expect(searchService.search.calls.mostRecent().args[0].configuration).toBe('publication');
    });

    it('returns null when the query fails', async () => {
      searchService.search.and.returnValue(createFailedRemoteDataObject$());

      expect(await firstValueFrom(service.count('publication'))).toBeNull();
    });

    it('returns null when the request throws', async () => {
      searchService.search.and.returnValue(throwError(() => new Error('network')));

      expect(await firstValueFrom(service.count('publication'))).toBeNull();
    });
  });

  describe('top', () => {
    it('returns the indexable objects of the results', async () => {
      searchService.search.and.returnValue(createSuccessfulRemoteDataObject$(pageOf(2, [{ name: 'A' }, { name: 'B' }])));

      const result = await firstValueFrom(service.top('orgunit', 5));

      expect(result.map((o: any) => o.name)).toEqual(['A', 'B']);
      expect(searchService.search.calls.mostRecent().args[0].pagination.pageSize).toBe(5);
    });

    it('returns an empty list when the query fails', async () => {
      searchService.search.and.returnValue(createFailedRemoteDataObject$());

      expect(await firstValueFrom(service.top('orgunit', 5))).toEqual([]);
    });
  });

  describe('latest', () => {
    it('sorts by accession date, newest first', async () => {
      searchService.search.and.returnValue(createSuccessfulRemoteDataObject$(pageOf(1, [{ name: 'New' }])));

      await firstValueFrom(service.latest('publication', 5));

      const sort = searchService.search.calls.mostRecent().args[0].sort;
      expect(sort.field).toBe('dc.date.accessioned');
      expect(sort.direction).toBe('DESC');
    });
  });

  describe('yearRange', () => {
    it('reads the first and last year from facet labels', () => {
      expect(service.range([
        { label: '1996 - 1999', count: 3 },
        { label: '2020 - 2024', count: 9 },
        { label: '2018', count: 1 },
      ])).toEqual({ min: 1996, max: 2024 });
    });

    it('returns null when no label has a year', () => {
      expect(service.range([{ label: 'unknown', count: 1 }])).toBeNull();
      expect(service.range([])).toBeNull();
    });
  });

  describe('topFacetValues', () => {
    it('returns an empty list when the backend has no such facet', async () => {
      searchConfigurationService.getConfig.and.returnValue(createSuccessfulRemoteDataObject$([
        Object.assign(new SearchFilterConfig(), { name: 'author' }),
      ]));

      expect(await firstValueFrom(service.topFacetValues('publication', 'subject', 10))).toEqual([]);
      expect(searchService.getFacetValuesFor).not.toHaveBeenCalled();
    });

    it('returns label and count of the facet values', async () => {
      searchConfigurationService.getConfig.and.returnValue(createSuccessfulRemoteDataObject$([
        Object.assign(new SearchFilterConfig(), { name: 'subject', pageSize: 5 }),
      ]));
      searchService.getFacetValuesFor.and.returnValue(createSuccessfulRemoteDataObject$(
        buildPaginatedList(new PageInfo(), [{ label: 'Coral', count: 4, value: 'Coral' }, { label: 'Marine', count: 2, value: 'Marine' }]),
      ));

      const result = await firstValueFrom(service.topFacetValues('publication', 'subject', 10));

      expect(result).toEqual([{ label: 'Coral', count: 4 }, { label: 'Marine', count: 2 }]);
      expect(searchService.getFacetValuesFor.calls.mostRecent().args[0].pageSize).toBe(10);
    });

    it('restricts the facet to the given filters', async () => {
      searchConfigurationService.getConfig.and.returnValue(createSuccessfulRemoteDataObject$([
        Object.assign(new SearchFilterConfig(), { name: 'subject', pageSize: 5 }),
      ]));
      searchService.getFacetValuesFor.and.returnValue(createSuccessfulRemoteDataObject$(buildPaginatedList(new PageInfo(), [])));

      await firstValueFrom(service.topFacetValues('publication', 'subject', 10, [yearFilter(2020, 2022)]));

      expect(searchService.getFacetValuesFor.calls.mostRecent().args[2].filters[0].values).toEqual(['[2020 TO 2022]']);
    });
  });

  describe('documentsPerYear', () => {
    it('returns an empty list when the date facet gives no years', async () => {
      spyOn(service, 'topFacetValues').and.returnValue(of([]));

      expect(await firstValueFrom(service.documentsPerYear('publication', 5))).toEqual([]);
    });

    it('counts one query per year, limited to the last N years', async () => {
      spyOn(service, 'topFacetValues').and.returnValue(of([{ label: '2015 - 2024', count: 50 }]));
      spyOn(service, 'count').and.callFake((_configuration, filters) =>
        of(filters[0].values[0] === '[2024 TO 2024]' ? 7 : 1));

      const result = await firstValueFrom(service.documentsPerYear('publication', 3));

      expect(result.map((r) => r.year)).toEqual([2022, 2023, 2024]);
      expect(result[2].count).toBe(7);
      expect(result[0].count).toBe(1);
    });

    it('does not go before the first year with data', async () => {
      spyOn(service, 'topFacetValues').and.returnValue(of([{ label: '2023 - 2024', count: 5 }]));
      spyOn(service, 'count').and.returnValue(of(2));

      const result = await firstValueFrom(service.documentsPerYear('publication', 10));

      expect(result.map((r) => r.year)).toEqual([2023, 2024]);
    });

    it('counts a year as zero when its query fails', async () => {
      spyOn(service, 'topFacetValues').and.returnValue(of([{ label: '2024', count: 5 }]));
      spyOn(service, 'count').and.returnValue(of(null));

      expect(await firstValueFrom(service.documentsPerYear('publication', 1))).toEqual([{ year: 2024, count: 0 }]);
    });
  });

  describe('documentsInYears', () => {
    it('counts one query per year of the range, both ends included', async () => {
      spyOn(service, 'count').and.callFake((_configuration, filters) =>
        of(filters[0].values[0] === '[2021 TO 2021]' ? 5 : 1));

      const result = await firstValueFrom(service.documentsInYears('publication', 2020, 2022));

      expect(result).toEqual([{ year: 2020, count: 1 }, { year: 2021, count: 5 }, { year: 2022, count: 1 }]);
    });

    it('keeps only the last years when the range is very long', async () => {
      spyOn(service, 'count').and.returnValue(of(0));

      const result = await firstValueFrom(service.documentsInYears('publication', 1900, 2024));

      expect(result.length).toBe(40);
      expect(result[result.length - 1].year).toBe(2024);
    });

    it('returns an empty list when the range is backwards', async () => {
      expect(await firstValueFrom(service.documentsInYears('publication', 2024, 2020))).toEqual([]);
    });
  });

  describe('yearFilter', () => {
    it('builds a discovery range filter on the publication year', () => {
      const filter = yearFilter(2018, 2022);

      expect(filter.key).toBe('f.dateIssued');
      expect(filter.values).toEqual(['[2018 TO 2022]']);
    });
  });

  describe('peoplePerYear', () => {
    it('counts the people who published in each year with a query on their years of publication', async () => {
      searchService.search.and.callFake((options: any) =>
        createSuccessfulRemoteDataObject$(pageOf(options.query === 'dc.coverage.temporal:2019' ? 61 : 0)));

      const result = await firstValueFrom(service.peoplePerYear('person', [2018, 2019]));

      expect(result).toEqual([{ year: 2018, count: 0 }, { year: 2019, count: 61 }]);
      expect(searchService.search.calls.first().args[0].configuration).toBe('person');
      expect(searchService.search.calls.first().args[0].query).toBe('dc.coverage.temporal:2018');
    });

    it('counts a year as zero when its query fails', async () => {
      searchService.search.and.returnValue(createFailedRemoteDataObject$());

      expect(await firstValueFrom(service.peoplePerYear('person', [2020]))).toEqual([{ year: 2020, count: 0 }]);
    });

    it('returns an empty list without years', async () => {
      expect(await firstValueFrom(service.peoplePerYear('person', []))).toEqual([]);
      expect(searchService.search).not.toHaveBeenCalled();
    });
  });
});
