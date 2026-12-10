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
const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * Modo claro/oscuro del tema. Pone `data-bs-theme` en <html>, que es lo que activa las variables oscuras de Bootstrap
 * y las del tema (ver styles/_dark-mode.scss).
 *
 * Prioridad: 1) la elección guardada del visitante (botón del header); 2) si no eligió, la preferencia del sistema
 * operativo, y sigue sus cambios mientras la página está abierta; 3) sin preferencia detectable, claro.
 * El script en línea de src/index.html aplica la misma regla antes de que arranque Angular, para evitar el parpadeo
 * claro→oscuro. En el servidor (SSR) no hace nada y, sin atributo, la hoja de estilos se queda en claro.
 */
@Injectable({ providedIn: 'root' })
export class OscrisThemeModeService {
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly mode = signal<OscrisThemeMode>('light');

  /** true si el visitante eligió un modo con el botón; entonces ya no se sigue al sistema */
  private explicit = false;

  constructor() {
    if (!this.isBrowser) {
      return;
    }
    const stored = this.readStored();
    this.explicit = stored !== null;
    this.mode.set(stored ?? this.systemMode());
    this.apply();

    // Mientras no haya elección propia, se sigue el cambio de modo del sistema (p. ej. automático al anochecer)
    const query = this.darkQuery();
    query?.addEventListener?.('change', (event: MediaQueryListEvent) => {
      if (!this.explicit) {
        this.mode.set(event.matches ? 'dark' : 'light');
        this.apply();
      }
    });

    // Las impresiones ("Export PDF") salen siempre en claro, aunque la pantalla esté en oscuro
    const view = this.document.defaultView;
    view?.addEventListener('beforeprint', () => this.document.documentElement.setAttribute('data-bs-theme', 'light'));
    view?.addEventListener('afterprint', () => this.apply());
  }

  set(mode: OscrisThemeMode): void {
    this.mode.set(mode);
    this.explicit = true;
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

  private readStored(): OscrisThemeMode | null {
    try {
      const stored = this.document.defaultView?.localStorage.getItem(STORAGE_KEY);
      if (stored === 'light' || stored === 'dark') {
        return stored;
      }
    } catch {
      // Sin acceso al almacenamiento: se decide por el sistema
    }
    // Incluye el valor "system" de versiones anteriores: equivale a no haber elegido
    return null;
  }

  private darkQuery(): MediaQueryList | null {
    try {
      return this.document.defaultView?.matchMedia?.(DARK_QUERY) ?? null;
    } catch {
      return null;
    }
  }

  private systemMode(): OscrisThemeMode {
    return this.darkQuery()?.matches ? 'dark' : 'light';
  }

  private apply(): void {
    this.document.documentElement.setAttribute('data-bs-theme', this.mode());
  }
}
