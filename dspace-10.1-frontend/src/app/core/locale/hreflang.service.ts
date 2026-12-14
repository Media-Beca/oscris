import {
  DOCUMENT,
  inject,
  Injectable,
} from '@angular/core';
import {
  NavigationEnd,
  Router,
} from '@angular/router';
import {
  APP_CONFIG,
  AppConfig,
} from '@dspace/config/app-config.interface';
import { filter } from 'rxjs/operators';

/** Languages announced to search engines (each one gets its own URL: ?lang=xx) */
export const HREFLANG_LANGUAGES = ['es', 'en', 'fr'];

/** Paths that are not meant to be indexed: no alternates are announced for them */
const NOT_INDEXED = /^\/(search|admin|login|logout|register|forgot|profile|mydspace|submit|workspaceitems|workflowitems|processes|statistics|subscriptions|import-external|auditlogs|reload)(\/|\?|$)/;

/**
 * OSCRIS: adds <link rel="alternate" hreflang="..."> tags to the page head on every navigation, so that search
 * engines index the Spanish, English and French version of each page (same path with ?lang=es|en|fr) and use the
 * URL without the parameter as x-default. Works in server-side rendering too (the tags are in the delivered HTML).
 */
@Injectable({ providedIn: 'root' })
export class HreflangService {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly appConfig: AppConfig = inject(APP_CONFIG);
  private listening = false;

  listenForRouteChange(): void {
    if (this.listening) {
      return;
    }
    this.listening = true;
    this.router.events.pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe((event: NavigationEnd) => this.update(event.urlAfterRedirects || event.url));
  }

  /**
   * Alternate URLs for a router URL: one per announced language plus x-default (without `lang`)
   */
  alternates(routerUrl: string): { hreflang: string, href: string }[] {
    const [pathAndQuery] = (routerUrl || '/').split('#');
    const [path, query = ''] = pathAndQuery.split('?');
    if (NOT_INDEXED.test(path)) {
      return [];
    }
    const params = query.split('&').filter((p) => p && !/^lang=/.test(p));
    const base = (this.appConfig.ui?.baseUrl || '').replace(/\/$/, '');
    const build = (lang?: string) => {
      const all = lang ? [...params, `lang=${lang}`] : params;
      return `${base}${path}${all.length ? '?' + all.join('&') : ''}`;
    };
    const active = HREFLANG_LANGUAGES.filter((code) =>
      (this.appConfig.languages || []).some((l) => l.code === code && l.active));
    if (active.length < 2) {
      return [];
    }
    return [
      ...active.map((code) => ({ hreflang: code, href: build(code) })),
      { hreflang: 'x-default', href: build() },
    ];
  }

  private update(routerUrl: string): void {
    const head: HTMLElement = this.document?.head;
    if (!head) {
      return;
    }
    head.querySelectorAll('link[data-oscris-hreflang]').forEach((el: Element) => el.remove());
    for (const alternate of this.alternates(routerUrl)) {
      const link = this.document.createElement('link');
      link.setAttribute('rel', 'alternate');
      link.setAttribute('hreflang', alternate.hreflang);
      link.setAttribute('href', alternate.href);
      link.setAttribute('data-oscris-hreflang', '');
      head.appendChild(link);
    }
  }
}
