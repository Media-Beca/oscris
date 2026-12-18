import {
  ComponentFixture,
  TestBed,
} from '@angular/core/testing';
import { UsageReportDataService } from '@dspace/core/statistics/usage-report-data.service';
import {
  createFailedRemoteDataObject$,
  createSuccessfulRemoteDataObject$,
} from '@dspace/core/utilities/remote-data.utils';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { OscrisBadgeWidgetsService } from '../external-widgets/oscris-badge-widgets.service';
import { OscrisConsentService } from '../external-widgets/oscris-consent.service';
import { OscrisDocumentMetricsComponent } from './document-metrics.component';
import { OscrisOpenAccessService } from './open-access.service';

describe('OscrisDocumentMetricsComponent', () => {
  let fixture: ComponentFixture<OscrisDocumentMetricsComponent>;
  let usageReports: jasmine.SpyObj<UsageReportDataService>;
  let widgets: jasmine.SpyObj<OscrisBadgeWidgetsService>;
  let modal: jasmine.SpyObj<NgbModal>;
  let consent: boolean;
  let open: boolean | null;

  const metadata: Record<string, string> = {
    'dc.identifier.doi': 'https://doi.org/10.1234/abc',
    'dc.identifier.openalex': 'https://openalex.org/W1',
    'dc.title': 'A title',
  };
  const item: any = {
    uuid: 'item-uuid',
    firstMetadataValue: (field: string) => metadata[field],
    allMetadataValues: () => [],
  };

  const render = () => {
    fixture = TestBed.createComponent(OscrisDocumentMetricsComponent);
    fixture.componentInstance.item = item;
    fixture.detectChanges();
  };
  const element = (selector: string): HTMLElement => fixture.nativeElement.querySelector(selector);

  beforeEach(async () => {
    consent = false;
    open = true;
    usageReports = jasmine.createSpyObj('UsageReportDataService', ['findById']);
    usageReports.findById.and.returnValue(createSuccessfulRemoteDataObject$(
      { points: [{ values: { views: 4 } }, { values: { views: 3 } }] } as any,
    ));
    widgets = jasmine.createSpyObj('OscrisBadgeWidgetsService', ['refresh']);
    modal = jasmine.createSpyObj('NgbModal', ['open']);
    modal.open.and.returnValue({ componentInstance: {} } as any);

    await TestBed.configureTestingModule({
      imports: [OscrisDocumentMetricsComponent, TranslateModule.forRoot()],
      providers: [
        { provide: UsageReportDataService, useValue: usageReports },
        { provide: OscrisOpenAccessService, useValue: { isOpen$: () => of(open), citations$: () => of(42) } },
        { provide: OscrisConsentService, useValue: { consent$: () => of(consent) } },
        { provide: OscrisBadgeWidgetsService, useValue: widgets },
        { provide: NgbModal, useValue: modal },
      ],
    }).compileComponents();
  });

  it('should show the views and the open access status', () => {
    render();

    expect(usageReports.findById).toHaveBeenCalledWith('item-uuid_TotalVisits');
    expect(element('.oscris-doc-views').textContent).toContain('7');
    expect(element('.oscris-doc-access').textContent).toContain('oscris.metrics.access.open');
  });

  it('should show citations (with source), views and downloads in this order, before the access type', () => {
    render();

    expect(usageReports.findById).toHaveBeenCalledWith('item-uuid_TotalDownloads');
    const order = Array.from(fixture.nativeElement.querySelectorAll('.oscris-doc-metrics > span'))
      .map((el: HTMLElement) => Array.from(el.classList).find((c) => /^oscris-doc-(citations|views|downloads|access)$/.test(c)));
    expect(order.slice(0, 4)).toEqual(['oscris-doc-citations', 'oscris-doc-views', 'oscris-doc-downloads', 'oscris-doc-access']);
    expect(element('.oscris-doc-citations').textContent).toContain('42');
    expect(element('.oscris-doc-citations').textContent).toContain('oscris.metrics.citations.provider');
  });

  it('should prefer the citations stored in the item (oscris.citations)', () => {
    metadata['oscris.citations'] = '000001234';
    render();
    delete metadata['oscris.citations'];

    expect(element('.oscris-doc-citations').textContent).toContain('1234');
  });

  it('should show closed access, and nothing when it is unknown', () => {
    open = false;
    render();
    expect(element('.oscris-doc-access').textContent).toContain('oscris.metrics.access.closed');

    open = null;
    render();
    expect(element('.oscris-doc-access')).toBeNull();
  });

  it('should hide the views when the report is not available', () => {
    usageReports.findById.and.returnValue(createFailedRemoteDataObject$('no', 401));
    render();

    expect(element('.oscris-doc-views')).toBeNull();
  });

  it('should not insert third-party badges without consent', () => {
    render();

    expect(element('.altmetric-embed')).toBeNull();
    expect(element('.__dimensions_badge_embed__')).toBeNull();
    expect(element('.plumx-plum-print-popup')).toBeNull();
    expect(widgets.refresh).not.toHaveBeenCalled();
  });

  it('should insert the badges by DOI with consent', async () => {
    consent = true;
    render();
    await fixture.whenStable();

    expect(element('.altmetric-embed').getAttribute('data-doi')).toBe('10.1234/abc');
    expect(element('.__dimensions_badge_embed__').getAttribute('data-doi')).toBe('10.1234/abc');
    expect(element('.plumx-plum-print-popup').getAttribute('href')).toBe('https://plu.mx/plum/a/?doi=10.1234/abc');
    expect(widgets.refresh.calls.allArgs().map(([provider]) => provider))
      .toEqual(jasmine.arrayContaining(['dimensions', 'altmetric', 'plumx']));
  });

  it('should open the citation window', () => {
    render();
    element('.oscris-doc-cite').click();

    expect(modal.open).toHaveBeenCalled();
    expect(modal.open.calls.mostRecent().returnValue.componentInstance.data.title).toBe('A title');
  });
});
