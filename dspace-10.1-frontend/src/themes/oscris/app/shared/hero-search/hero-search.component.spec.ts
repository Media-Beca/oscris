import {
  ComponentFixture,
  fakeAsync,
  TestBed,
  tick,
} from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { OscrisHeroSearchComponent } from './hero-search.component';
import {
  OscrisSearchSuggestionsService,
  SuggestionGroup,
} from './search-suggestions.service';

describe('OscrisHeroSearchComponent', () => {
  let fixture: ComponentFixture<OscrisHeroSearchComponent>;
  let suggest: jasmine.Spy;
  let router: jasmine.SpyObj<Router>;

  const groups: SuggestionGroup[] = [
    {
      type: 'publication', labelKey: 'oscris.suggest.documents',
      items: [
        { type: 'publication', label: 'Universal health', detail: '2024', route: '/entities/publication/1' },
        { type: 'publication', label: 'University links', detail: null, route: '/entities/publication/2' },
      ],
    },
    {
      type: 'orgunit', labelKey: 'oscris.suggest.institutions',
      items: [{ type: 'orgunit', label: 'Universidad de la Romana', detail: 'Dominican Republic', route: '/entities/orgunit/3' }],
    },
  ];

  const input = () => fixture.nativeElement.querySelector('input') as HTMLInputElement;
  const options = () => Array.from(fixture.nativeElement.querySelectorAll('[role=option]')) as HTMLElement[];

  const type = (text: string) => {
    input().value = text;
    input().dispatchEvent(new Event('input'));
    tick(150);
    fixture.detectChanges();
  };

  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, cancelable: true });
    input().dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };

  beforeEach(async () => {
    suggest = jasmine.createSpy('suggest').and.returnValue(of(groups));
    router = jasmine.createSpyObj<Router>('Router', ['navigate', 'navigateByUrl']);

    await TestBed.configureTestingModule({
      imports: [OscrisHeroSearchComponent, TranslateModule.forRoot()],
      providers: [
        { provide: OscrisSearchSuggestionsService, useValue: { suggest } },
        { provide: Router, useValue: router },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OscrisHeroSearchComponent);
    fixture.detectChanges();
  });

  it('is a combobox that starts collapsed', () => {
    expect(input().getAttribute('role')).toBe('combobox');
    expect(input().getAttribute('aria-expanded')).toBe('false');
    expect(options().length).toBe(0);
  });

  it('suggests from the first letter, grouped by type', fakeAsync(() => {
    type('u');

    expect(suggest).toHaveBeenCalledWith('u');
    expect(input().getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.querySelectorAll('[role=group]').length).toBe(2);
    expect(options().length).toBe(3);
  }));

  it('waits until the user stops typing before asking', fakeAsync(() => {
    input().value = 'un';
    input().dispatchEvent(new Event('input'));
    tick(50);
    input().value = 'uni';
    input().dispatchEvent(new Event('input'));
    tick(150);

    expect(suggest).toHaveBeenCalledTimes(1);
    expect(suggest).toHaveBeenCalledWith('uni');
  }));

  it('shows nothing when the field is emptied', fakeAsync(() => {
    type('u');
    type('');

    expect(input().getAttribute('aria-expanded')).toBe('false');
    expect(options().length).toBe(0);
  }));

  it('moves through every suggestion with the arrows, wrapping around', fakeAsync(() => {
    type('u');

    press('ArrowDown');
    expect(input().getAttribute('aria-activedescendant')).toBe('oscris-suggest-0');
    press('ArrowDown');
    press('ArrowDown');
    expect(input().getAttribute('aria-activedescendant')).toBe('oscris-suggest-2');
    press('ArrowDown');
    expect(input().getAttribute('aria-activedescendant')).toBe('oscris-suggest-0');
    press('ArrowUp');
    expect(input().getAttribute('aria-activedescendant')).toBe('oscris-suggest-2');
    expect(options()[2].getAttribute('aria-selected')).toBe('true');
  }));

  it('opens the page of the highlighted suggestion with Enter', fakeAsync(() => {
    type('u');
    press('ArrowDown');
    press('ArrowDown');

    const event = press('Enter');

    expect(event.defaultPrevented).toBeTrue();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/entities/publication/2');
    expect(input().getAttribute('aria-expanded')).toBe('false');
  }));

  it('opens the page of a suggestion when it is clicked', fakeAsync(() => {
    type('u');

    options()[2].click();

    expect(router.navigateByUrl).toHaveBeenCalledWith('/entities/orgunit/3');
  }));

  it('runs the normal search with Enter when no suggestion is highlighted', fakeAsync(() => {
    type('uni');

    const event = press('Enter');
    expect(event.defaultPrevented).toBeFalse();

    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    expect(router.navigate).toHaveBeenCalledWith(['/search'], { queryParams: { query: 'uni' } });
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  }));

  it('closes with Escape and keeps what was typed', fakeAsync(() => {
    type('uni');

    const event = press('Escape');

    expect(event.defaultPrevented).toBeTrue();
    expect(input().getAttribute('aria-expanded')).toBe('false');
    expect(input().value).toBe('uni');
  }));

  it('closes when the user clicks outside', fakeAsync(() => {
    type('uni');

    document.body.click();
    fixture.detectChanges();

    expect(input().getAttribute('aria-expanded')).toBe('false');
  }));
});
