import {
  AsyncPipe,
  DOCUMENT,
  isPlatformBrowser,
} from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  PLATFORM_ID,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
} from '@angular/router';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';
import {
  fromEvent,
  Observable,
} from 'rxjs';
import { auditTime, filter } from 'rxjs/operators';
import { ThemedLangSwitchComponent } from 'src/app/shared/lang-switch/themed-lang-switch.component';

import { ContextHelpToggleComponent } from '../../../../app/header/context-help-toggle/context-help-toggle.component';
import { HeaderComponent as BaseComponent } from '../../../../app/header/header.component';
import { ThemedNavbarComponent } from '../../../../app/navbar/themed-navbar.component';
import { ThemedAuthNavMenuComponent } from '../../../../app/shared/auth-nav-menu/themed-auth-nav-menu.component';
import { ImpersonateNavbarComponent } from '../../../../app/shared/impersonate-navbar/impersonate-navbar.component';
import { OscrisSubjectLinksComponent } from '../shared/subject-areas/subject-links.component';
import { OscrisThemeToggleComponent } from '../shared/theme-toggle/theme-toggle.component';

/**
 * Represents the header with the logo and simple navigation
 */
@Component({
  selector: 'ds-themed-header',
  styleUrls: ['header.component.scss'],
  templateUrl: 'header.component.html',
  imports: [
    AsyncPipe,
    ContextHelpToggleComponent,
    ImpersonateNavbarComponent,
    NgbDropdownModule,
    OscrisSubjectLinksComponent,
    OscrisThemeToggleComponent,
    RouterLink,
    ThemedAuthNavMenuComponent,
    ThemedLangSwitchComponent,
    ThemedNavbarComponent,
    TranslateModule,
  ],
})
export class HeaderComponent extends BaseComponent implements OnInit {
  public isNavBarCollapsed$: Observable<boolean>;

  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly destroyRef = inject(DestroyRef);
  private readonly scrolledPastHomeLinks = signal(false);
  private readonly currentUrl = signal(this.router.url);

  protected readonly showHeaderSubjectLinks = computed(() =>
    !this.isHomePage(this.currentUrl()) || this.scrolledPastHomeLinks(),
  );

  ngOnInit() {
    super.ngOnInit();
    this.isNavBarCollapsed$ = this.menuService.isMenuCollapsed(this.menuID);

    if (!this.isBrowser) {
      return;
    }
    const view = this.document.defaultView;
    if (!view) {
      return;
    }

    fromEvent(view, 'scroll', { passive: true }).pipe(
      auditTime(50),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.updateHeaderLinksVisibility());

    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((event) => {
      this.currentUrl.set(event.urlAfterRedirects);
      this.scrolledPastHomeLinks.set(false);
      setTimeout(() => this.updateHeaderLinksVisibility());
    });

    setTimeout(() => this.updateHeaderLinksVisibility());
  }

  private isHomePage(url: string): boolean {
    const path = url.split('?')[0].split('#')[0].replace(/\/+$/, '');
    return path === '' || path === '/home';
  }

  private updateHeaderLinksVisibility(): void {
    if (!this.isBrowser) {
      return;
    }
    const setInBar = (visible: boolean) => {
      this.scrolledPastHomeLinks.set(visible);
      this.document.body.classList.toggle('oscris-header-links-in-bar', visible);
    };

    if (!this.isHomePage(this.currentUrl())) {
      setInBar(false);
      return;
    }

    const view = this.document.defaultView;
    const homeLinks = this.document.querySelector<HTMLElement>('.oscris-subject-links-home');
    if (!view || !homeLinks) {
      setInBar((view?.scrollY ?? 0) > 120);
      return;
    }

    const header = this.document.querySelector<HTMLElement>('#main-site-header');
    const headerHeight = header?.getBoundingClientRect().height ?? 0;
    setInBar(homeLinks.getBoundingClientRect().top <= headerHeight + 16);
  }
}
