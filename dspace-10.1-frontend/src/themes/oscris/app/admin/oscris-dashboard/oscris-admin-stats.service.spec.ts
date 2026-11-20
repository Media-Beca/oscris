import { buildPaginatedList } from '@dspace/core/data/paginated-list.model';
import { PageInfo } from '@dspace/core/shared/page-info.model';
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
  filterMonths,
  growthPercent,
  monthLabel,
  OscrisAdminStatsService,
} from './oscris-admin-stats.service';

describe('OscrisAdminStatsService', () => {
  let siteService: jasmine.SpyObj<any>;
  let usageReportService: jasmine.SpyObj<any>;
  let epersonService: jasmine.SpyObj<any>;
  let service: OscrisAdminStatsService;

  beforeEach(() => {
    siteService = jasmine.createSpyObj('SiteDataService', ['find']);
    usageReportService = jasmine.createSpyObj('UsageReportDataService', ['getStatistic']);
    epersonService = jasmine.createSpyObj('EPersonDataService', ['searchByScope']);
    siteService.find.and.returnValue(of({ id: 'site-1' }));
    service = new OscrisAdminStatsService(siteService, usageReportService, epersonService);
  });

  describe('siteUsage', () => {
    it('reads the report of the site and maps its points to label and views', async () => {
      usageReportService.getStatistic.and.returnValue(of({
        points: [
          { label: 'April 2026', values: { views: 12 } },
          { label: 'May 2026', values: { views: 0 } },
        ],
      }));

      const result = await firstValueFrom(service.siteUsage('TotalVisitsPerMonth'));

      expect(usageReportService.getStatistic).toHaveBeenCalledWith('site-1', 'TotalVisitsPerMonth');
      expect(result).toEqual([{ label: 'April 2026', count: 12 }, { label: 'May 2026', count: 0 }]);
    });

    it('returns an empty list when the report cannot be read', async () => {
      usageReportService.getStatistic.and.returnValue(throwError(() => new Error('404')));

      expect(await firstValueFrom(service.siteUsage('TopCountries'))).toEqual([]);
    });
  });

  describe('totalVisits', () => {
    it('adds up the views of the report', async () => {
      usageReportService.getStatistic.and.returnValue(of({ points: [{ label: 'Site', values: { views: 117 } }] }));

      expect(await firstValueFrom(service.totalVisits())).toBe(117);
    });

    it('returns null when there is no data', async () => {
      usageReportService.getStatistic.and.returnValue(of({ points: [] }));

      expect(await firstValueFrom(service.totalVisits())).toBeNull();
    });
  });

  describe('accounts', () => {
    it('returns the total number of user accounts', async () => {
      const page = buildPaginatedList(Object.assign(new PageInfo(), { totalElements: 7, elementsPerPage: 1, currentPage: 1 }), []);
      epersonService.searchByScope.and.returnValue(createSuccessfulRemoteDataObject$(page));

      expect(await firstValueFrom(service.accounts())).toBe(7);
    });

    it('returns null when the API refuses the request', async () => {
      epersonService.searchByScope.and.returnValue(createFailedRemoteDataObject$());

      expect(await firstValueFrom(service.accounts())).toBeNull();
    });
  });
});

describe('growthPercent', () => {
  it('compares the last value with the previous one', () => {
    expect(growthPercent([10, 20, 25])).toBe(25);
    expect(growthPercent([40, 30])).toBe(-25);
  });

  it('is null when there is nothing to compare', () => {
    expect(growthPercent([])).toBeNull();
    expect(growthPercent([5])).toBeNull();
    expect(growthPercent([0, 5])).toBeNull();
  });

  it('is null when the previous value is too small to compare against', () => {
    expect(growthPercent([1, 4])).toBeNull();
    expect(growthPercent([9, 30])).toBeNull();
    expect(growthPercent([1, 4], 1)).toBe(300);
  });
});

describe('monthLabel', () => {
  it('formats the English month of the backend in the given language', () => {
    expect(monthLabel('April 2026', 'en')).toBe('Apr 2026');
    expect(monthLabel('April 2026', 'es')).toContain('abr');
  });

  it('can leave out the year for narrow screens', () => {
    expect(monthLabel('April 2026', 'en', false)).toBe('Apr');
  });

  it('keeps labels it does not recognise', () => {
    expect(monthLabel('Total', 'en')).toBe('Total');
  });
});

describe('filterMonths', () => {
  const months = [
    { label: 'April 2026', count: 1 },
    { label: 'May 2026', count: 2 },
    { label: 'June 2026', count: 3 },
    { label: 'January 2027', count: 4 },
  ];

  it('keeps the months between both dates, ends included at month level', () => {
    expect(filterMonths(months, '2026-05-20', '2026-06-02').map((m) => m.count)).toEqual([2, 3]);
  });

  it('does not limit a side that is empty', () => {
    expect(filterMonths(months, '2026-06-01', '').map((m) => m.count)).toEqual([3, 4]);
    expect(filterMonths(months, '', '2026-04-30').map((m) => m.count)).toEqual([1]);
    expect(filterMonths(months, '', '').length).toBe(4);
  });

  it('drops labels it does not recognise', () => {
    expect(filterMonths([{ label: 'Total' }], '', '')).toEqual([]);
  });
});
