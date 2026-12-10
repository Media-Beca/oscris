import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { OscrisThemeModeService } from './theme-mode.service';

const STORAGE_KEY = 'oscris-theme-mode';

describe('OscrisThemeModeService', () => {
  const attribute = () => document.documentElement.getAttribute('data-bs-theme');

  const createService = (platformId = 'browser') => {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: platformId }] });
    return TestBed.inject(OscrisThemeModeService);
  };

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEY);
    document.documentElement.removeAttribute('data-bs-theme');
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEY);
    document.documentElement.removeAttribute('data-bs-theme');
  });

  /** Simula la preferencia del sistema y permite dispararle un cambio */
  const fakeSystem = (dark: boolean) => {
    let listener: ((event: MediaQueryListEvent) => void) | undefined;
    const query = {
      matches: dark,
      addEventListener: (_type: string, fn: (event: MediaQueryListEvent) => void) => listener = fn,
    } as unknown as MediaQueryList;
    spyOn(window, 'matchMedia').and.returnValue(query);
    return (nowDark: boolean) => listener?.({ matches: nowDark } as MediaQueryListEvent);
  };

  it('uses the light mode when the system is light', () => {
    fakeSystem(false);
    const service = createService();

    expect(service.mode()).toBe('light');
    expect(attribute()).toBe('light');
  });

  it('follows the system preference when there is no stored choice', () => {
    fakeSystem(true);
    const service = createService();

    expect(service.mode()).toBe('dark');
    expect(attribute()).toBe('dark');
  });

  it('follows system changes while there is no explicit choice', () => {
    const change = fakeSystem(false);
    const service = createService();

    change(true);
    expect(service.mode()).toBe('dark');
    expect(attribute()).toBe('dark');
  });

  it('ignores system changes after an explicit choice', () => {
    const change = fakeSystem(false);
    const service = createService();
    service.set('light');

    change(true);
    expect(service.mode()).toBe('light');
    expect(attribute()).toBe('light');
  });

  it('a stored choice wins over the system preference', () => {
    fakeSystem(true);
    localStorage.setItem(STORAGE_KEY, 'light');

    expect(createService().mode()).toBe('light');
  });

  it('applies and remembers an explicit choice', () => {
    const service = createService();

    service.set('dark');

    expect(service.mode()).toBe('dark');
    expect(attribute()).toBe('dark');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('dark');
  });

  it('toggles between light and dark', () => {
    fakeSystem(false);
    const service = createService();

    service.toggle();
    expect(service.mode()).toBe('dark');
    expect(attribute()).toBe('dark');

    service.toggle();
    expect(service.mode()).toBe('light');
    expect(attribute()).toBe('light');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('light');
  });

  it('restores the stored choice on startup', () => {
    localStorage.setItem(STORAGE_KEY, 'dark');

    const service = createService();

    expect(service.mode()).toBe('dark');
    expect(attribute()).toBe('dark');
  });

  it('treats a former "system" stored value as no choice', () => {
    fakeSystem(true);
    localStorage.setItem(STORAGE_KEY, 'system');

    expect(createService().mode()).toBe('dark');
  });

  it('still switches when storage is blocked', () => {
    fakeSystem(false);
    const service = createService();
    spyOn(Storage.prototype, 'setItem').and.throwError('blocked');

    expect(() => service.toggle()).not.toThrow();
    expect(attribute()).toBe('dark');
  });

  it('prints in light mode and goes back to the chosen mode afterwards', () => {
    const service = createService();
    service.set('dark');

    window.dispatchEvent(new Event('beforeprint'));
    expect(attribute()).toBe('light');

    window.dispatchEvent(new Event('afterprint'));
    expect(attribute()).toBe('dark');
  });

  it('does nothing on the server', () => {
    const service = createService('server');

    expect(service.mode()).toBe('light');
    expect(attribute()).toBeNull();
  });
});
