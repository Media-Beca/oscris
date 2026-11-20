import {
  DOCUMENT,
  isPlatformBrowser,
} from '@angular/common';
import {
  Inject,
  Injectable,
  PLATFORM_ID,
} from '@angular/core';

/**
 * Carga scripts de terceros una sola vez y solo en el navegador.
 * Quien lo use debe haber comprobado antes el consentimiento del usuario.
 */
@Injectable({ providedIn: 'root' })
export class OscrisScriptLoaderService {

  private readonly loading = new Map<string, Promise<void>>();

  constructor(
    @Inject(DOCUMENT) protected document: Document,
    @Inject(PLATFORM_ID) protected platformId: object,
  ) {
  }

  /**
   * Añade el script a la página (si no estaba) y resuelve cuando termina de cargar.
   */
  load(src: string): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) {
      return Promise.resolve();
    }
    if (!this.loading.has(src)) {
      this.loading.set(src, new Promise<void>((resolve, reject) => {
        const script = this.document.createElement('script');
        script.src = src;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => {
          // Permite reintentar si falló (p. ej. sin conexión)
          this.loading.delete(src);
          script.remove();
          reject(new Error(`No se pudo cargar ${src}`));
        };
        this.document.body.appendChild(script);
      }));
    }
    return this.loading.get(src);
  }
}
