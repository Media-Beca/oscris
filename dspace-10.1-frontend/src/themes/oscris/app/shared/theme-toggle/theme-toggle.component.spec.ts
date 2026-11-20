import { signal } from '@angular/core';
import {
  ComponentFixture,
  TestBed,
} from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';

import {
  OscrisThemeMode,
  OscrisThemeModeService,
} from './theme-mode.service';
import { OscrisThemeToggleComponent } from './theme-toggle.component';

describe('OscrisThemeToggleComponent', () => {
  let fixture: ComponentFixture<OscrisThemeToggleComponent>;
  let mode: ReturnType<typeof signal<OscrisThemeMode>>;
  let service: { mode: typeof mode, toggle: jasmine.Spy };

  const button = () => fixture.nativeElement.querySelector('#oscris-theme-toggle') as HTMLButtonElement;
  const icon = () => button().querySelector('svg');

  beforeEach(async () => {
    mode = signal<OscrisThemeMode>('light');
    service = {
      mode,
      toggle: jasmine.createSpy('toggle').and.callFake(() => mode.set(mode() === 'dark' ? 'light' : 'dark')),
    };

    await TestBed.configureTestingModule({
      imports: [OscrisThemeToggleComponent, TranslateModule.forRoot()],
      providers: [{ provide: OscrisThemeModeService, useValue: service }],
    }).compileComponents();

    fixture = TestBed.createComponent(OscrisThemeToggleComponent);
    fixture.detectChanges();
  });

  it('is a single accessible button, not a menu', () => {
    expect(button()).toBeTruthy();
    expect(button().getAttribute('aria-label')).toBeTruthy();
    expect(button().getAttribute('aria-haspopup')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('button').length).toBe(1);
  });

  it('shows the moon in light mode and the sun in dark mode', () => {
    expect(icon().classList).toContain('moon');

    mode.set('dark');
    fixture.detectChanges();
    expect(icon().classList).toContain('sun');
  });

  it('names the mode it switches to', () => {
    expect(button().getAttribute('aria-label')).toBe('oscris.theme.to-dark');

    mode.set('dark');
    fixture.detectChanges();
    expect(button().getAttribute('aria-label')).toBe('oscris.theme.to-light');
  });

  it('switches the mode with one click', () => {
    button().click();
    fixture.detectChanges();

    expect(service.toggle).toHaveBeenCalledTimes(1);
    expect(mode()).toBe('dark');
    expect(icon().classList).toContain('sun');
  });
});
