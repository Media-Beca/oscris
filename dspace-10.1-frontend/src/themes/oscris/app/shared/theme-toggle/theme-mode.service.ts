import {
  DOCUMENT,
  isPlatformBrowser,
} from '@angular/common';
import {
  inject,
  Injectable,
  PLATFORM_ID,
  signal,
} from '@angular/core';

export type OscrisThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'oscris-theme-mode';

/**
 * Modo claro/oscuro del tema. Pone `data-bs-theme` en <html>, que es lo que activa las variables oscuras de Bootstrap
 * y las del tema (ver styles/_dark-mode.scss). Solo hay dos modos y el predeterminado es el claro: no sigue la
 * preferencia del sistema operativo. La elección se guarda en el navegador; en el servidor (SSR) no hace nada y, sin
 * atributo, la hoja de estilos se queda en claro.
 */
@Injectable({ providedIn: 'root' })
export class OscrisThemeModeService {
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly mode = signal<OscrisThemeMode>('light');

  constructor() {
    if (!this.isBrowser) {
      return;
    }
    this.mode.set(this.read());
    this.apply();

    // Las impresiones ("Export PDF") salen siempre en claro, aunque la pantalla esté en oscuro
    const view = this.document.defaultView;
    view?.addEventListener('beforeprint', () => this.document.documentElement.setAttribute('data-bs-theme', 'light'));
    view?.addEventListener('afterprint', () => this.apply());
  }

  set(mode: OscrisThemeMode): void {
    this.mode.set(mode);
    try {
      this.document.defaultView?.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Almacenamiento bloqueado (modo privado, cookies desactivadas): el cambio vale solo para esta visita
    }
    this.apply();
  }

  /** Pasa de claro a oscuro y de oscuro a claro */
  toggle(): void {
    this.set(this.mode() === 'dark' ? 'light' : 'dark');
  }

  private read(): OscrisThemeMode {
    try {
      const stored = this.document.defaultView?.localStorage.getItem(STORAGE_KEY);
      if (stored === 'light' || stored === 'dark') {
        return stored;
      }
    } catch {
      // Sin acceso al almacenamiento: se usa el claro
    }
    // Incluye el valor "system" de versiones anteriores, que ya no existe
    return 'light';
  }

  private apply(): void {
    this.document.documentElement.setAttribute('data-bs-theme', this.mode());
  }
}
