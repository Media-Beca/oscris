import {
  ComponentFixture,
  fakeAsync,
  TestBed,
  tick,
} from '@angular/core/testing';

import {
  COUNT_UP_DURATION,
  countAt,
  OscrisCountUpComponent,
} from './count-up.component';

describe('countAt', () => {
  it('starts at the origin and ends exactly at the target', () => {
    expect(countAt(0, 500, 0)).toBe(0);
    expect(countAt(0, 500, 1)).toBe(500);
    expect(countAt(0, 500, 1.5)).toBe(500);
  });

  it('rises monotonically, braking at the end, and only gives integers', () => {
    const values = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1].map((progress) => countAt(0, 1000, progress));

    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(values.every(Number.isInteger)).toBeTrue();
    // Frenado final: la primera mitad del tiempo recorre más de la mitad del valor
    expect(countAt(0, 1000, 0.5)).toBeGreaterThan(500);
  });

  it('can also count down from a higher value', () => {
    expect(countAt(100, 40, 1)).toBe(40);
    expect(countAt(100, 40, 0.5)).toBeLessThan(100);
    expect(countAt(100, 40, 0.5)).toBeGreaterThan(40);
  });
});

describe('OscrisCountUpComponent', () => {
  let fixture: ComponentFixture<OscrisCountUpComponent>;

  const visible = () => fixture.nativeElement.querySelector('[aria-hidden="true"]').textContent;
  const readable = () => fixture.nativeElement.querySelector('.visually-hidden').textContent;

  const create = (value: number | null | undefined, reducedMotion = false) => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: reducedMotion } as MediaQueryList);
    fixture = TestBed.createComponent(OscrisCountUpComponent);
    fixture.componentRef.setInput('value', value);
    fixture.detectChanges();
  };

  beforeEach(() => TestBed.configureTestingModule({ imports: [OscrisCountUpComponent] }));

  it('counts up from zero and ends on the value', fakeAsync(() => {
    create(15920);

    expect(visible()).toBe('0');
    tick(COUNT_UP_DURATION / 2);
    fixture.detectChanges();
    expect(+visible()).toBeGreaterThan(0);
    expect(+visible()).toBeLessThan(15920);

    tick(COUNT_UP_DURATION);
    fixture.detectChanges();
    expect(visible()).toBe('15920');
  }));

  it('gives screen readers only the final value, never the intermediate ones', fakeAsync(() => {
    create(300);
    tick(COUNT_UP_DURATION / 3);
    fixture.detectChanges();

    expect(readable()).toBe('300');
    expect(fixture.nativeElement.querySelector('[aria-hidden="true"]')).not.toBeNull();
    tick(COUNT_UP_DURATION);
  }));

  it('shows the value directly when the user asks for reduced motion', () => {
    create(250, true);

    expect(visible()).toBe('250');
  });

  it('shows nothing without a value', () => {
    create(null);

    expect(visible()).toBe('');
    expect(readable()).toBe('');
  });

  it('keeps counting from where it was when the value changes', fakeAsync(() => {
    create(100);
    tick(COUNT_UP_DURATION * 2);
    fixture.detectChanges();
    expect(visible()).toBe('100');

    fixture.componentRef.setInput('value', 400);
    fixture.detectChanges();
    expect(visible()).toBe('100');
    tick(COUNT_UP_DURATION * 2);
    fixture.detectChanges();

    expect(visible()).toBe('400');
  }));
});
