import {
  inject,
  Injectable,
} from '@angular/core';

import { OscrisScriptLoaderService } from './oscris-script-loader.service';

export type BadgeProvider = 'dimensions' | 'altmetric' | 'plumx';

/** Scripts oficiales de los widgets (ver docs.altmetric.com/badges, plu.mx/developers/widgets y badge.dimensions.ai) */
const WIDGETS: Record<BadgeProvider, { script: string; init: (win: any) => void }> = {
  dimensions: {
    script: 'https://badge.dimensions.ai/badge.js',
    init: (win) => win.__dimensions_embed?.addBadges?.(),
  },
  altmetric: {
    script: 'https://embed.altmetric.com/assets/embed.js',
    init: (win) => win._altmetric_embed_init?.(),
  },
  plumx: {
    script: 'https://cdn.plu.mx/widget-popup.js',
    init: (win) => win.__plumX?.widgets?.init?.(),
  },
};

/**
 * Carga el script de un widget de métricas y dibuja los que haya pendientes en la página. Varias peticiones seguidas
 * (una por tarjeta de una lista) se juntan en una sola. Quien lo use debe haber comprobado antes el consentimiento.
 */
@Injectable({ providedIn: 'root' })
export class OscrisBadgeWidgetsService {

  private readonly scripts = inject(OscrisScriptLoaderService);
  private readonly scheduled = new Set<BadgeProvider>();

  refresh(provider: BadgeProvider): void {
    if (this.scheduled.has(provider)) {
      return;
    }
    this.scheduled.add(provider);
    setTimeout(() => {
      this.scheduled.delete(provider);
      const widget = WIDGETS[provider];
      this.scripts.load(widget.script)
        .then(() => widget.init(window))
        .catch(() => undefined);
    });
  }
}
