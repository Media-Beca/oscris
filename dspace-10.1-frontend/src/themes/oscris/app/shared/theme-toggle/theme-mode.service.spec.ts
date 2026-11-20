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

  it('uses the light mode by default', () => {
    const service = createService();

    expect(service.mode()).toBe('light');
    expect(attribute()).toBe('light');
  });

  it('does not follow the system preference, even if the system is dark', () => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);

    const service = createService();

    expect(service.mode()).toBe('light');
    expect(attribute()).toBe('light');
    expect(window.matchMedia).not.toHaveBeenCalled();
  });

  it('applies and remembers an explicit choice', () => {
    const service = createService();

    service.set('dark');

    expect(service.mode()).toBe('dark');
    expect(attribute()).toBe('dark');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('dark');
  });

  it('toggles between light and dark', () => {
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

  it('falls back to light with a former "system" stored value', () => {
    localStorage.setItem(STORAGE_KEY, 'system');

    expect(createService().mode()).toBe('light');
  });

  it('still switches when storage is blocked', () => {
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
