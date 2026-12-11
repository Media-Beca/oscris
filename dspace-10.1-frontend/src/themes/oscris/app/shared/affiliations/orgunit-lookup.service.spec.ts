import {
  fakeAsync,
  flushMicrotasks,
  TestBed,
} from '@angular/core/testing';
import { Item } from '@dspace/core/shared/item.model';
import { createSuccessfulRemoteDataObject$ } from '@dspace/core/utilities/remote-data.utils';
import { SearchService } from 'src/app/shared/search/search.service';

import {
  OscrisOrgUnitLookupService,
  sameOrgName,
} from './orgunit-lookup.service';

const orgUnit = (uuid: string, legalName: string): Item => Object.assign(new Item(), {
  uuid,
  // Lo pone el serializador de la API en los objetos reales; getDSORoute lo usa para saber que es un ítem
  type: Item.type.value,
  metadata: {
    'organization.legalName': [{ value: legalName }],
    'dspace.entity.type': [{ value: 'OrgUnit' }],
  },
});
const page = (...items: any[]) => createSuccessfulRemoteDataObject$({ page: items.map((indexableObject) => ({ indexableObject })), totalElements: items.length });

describe('sameOrgName', () => {
  it('should compare names without accents, case or punctuation, and accept a longer campus name', () => {
    expect(sameOrgName('Instituto Tecnológico de Santo Domingo', 'INSTITUTO TECNOLOGICO DE SANTO DOMINGO')).toBeTrue();
    expect(sameOrgName('Pontificia Universidad Catolica Madre y Maestra - Campus Santo Domingo', 'Pontificia Universidad Católica Madre y Maestra')).toBeTrue();
    expect(sameOrgName('Universidad del Caribe', 'Universidad del Caribe (UNICARIBE)')).toBeTrue();
    expect(sameOrgName('Universidad', 'Universidad Iberoamericana')).toBeTrue();
    expect(sameOrgName('Universidad del Caribe', 'Universidad Iberoamericana')).toBeFalse();
    expect(sameOrgName('', 'X')).toBeFalse();
  });
});

describe('OscrisOrgUnitLookupService', () => {
  let search: jasmine.Spy;
  let service: OscrisOrgUnitLookupService;

  const run = (org: { name: string, ror?: string | null }) => {
    let route: string | null | undefined;
    service.route$(org).subscribe((value) => route = value);
    flushMicrotasks();
    return route;
  };
  const query = (call: number) => search.calls.argsFor(call)[0].query;

  beforeEach(() => {
    search = jasmine.createSpy('search');
    TestBed.configureTestingModule({ providers: [{ provide: SearchService, useValue: { search } }] });
    service = TestBed.inject(OscrisOrgUnitLookupService);
  });

  it('should find the institution by ROR', fakeAsync(() => {
    search.and.returnValue(page(orgUnit('u-intec', 'Instituto Tecnológico de Santo Domingo')));

    expect(run({ name: 'INTEC', ror: 'https://ror.org/047st1n79' })).toBe('/entities/orgunit/u-intec');
    expect(query(0)).toBe('organization.identifier.ror:"https://ror.org/047st1n79"');
    expect(search).toHaveBeenCalledTimes(1);
  }));

  it('should fall back to the exact name when there is no ROR, ignoring other names', fakeAsync(() => {
    search.and.returnValue(page(orgUnit('u-unibe', 'Universidad Iberoamericana'), orgUnit('u-other', 'Universidad Iberoamericana de Puebla Norte')));

    expect(run({ name: 'Universidad Iberoamericana' })).toBe('/entities/orgunit/u-unibe');
    expect(query(0)).toBe('organization.legalName:"Universidad Iberoamericana"');
  }));

  it('should return null when the institution is not in OSCRIS or the name is ambiguous', fakeAsync(() => {
    search.and.returnValue(page());
    expect(run({ name: 'Universidad del Caribe', ror: 'https://ror.org/04hm3y828' })).toBeNull();

    search.and.returnValue(page(orgUnit('a', 'Universidad X'), orgUnit('b', 'Universidad X')));
    expect(run({ name: 'Universidad X' })).toBeNull();
  }));

  it('should remember the answer', fakeAsync(() => {
    search.and.returnValue(page(orgUnit('u-intec', 'INTEC')));
    run({ name: 'INTEC', ror: 'https://ror.org/047st1n79' });
    run({ name: 'INTEC', ror: 'https://ror.org/047st1n79' });

    expect(search).toHaveBeenCalledTimes(1);
  }));
});
