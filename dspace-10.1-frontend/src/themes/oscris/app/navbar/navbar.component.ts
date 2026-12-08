import {
  AsyncPipe,
  NgClass,
  NgComponentOutlet,
} from '@angular/common';
import { Component } from '@angular/core';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';
import { map } from 'rxjs/operators';

import { NavbarComponent as BaseComponent } from '../../../../app/navbar/navbar.component';
import { slideMobileNav } from '../../../../app/shared/animations/slide';
import { ThemedUserMenuComponent } from '../../../../app/shared/auth-nav-menu/user-menu/themed-user-menu.component';
import { OscrisExploreMenuComponent } from '../shared/explore-menu/explore-menu.component';

/**
 * Component representing the public navbar
 */
@Component({
  selector: 'ds-themed-navbar',
  styleUrls: ['./navbar.component.scss'],
  templateUrl: './navbar.component.html',
  animations: [slideMobileNav],
  imports: [
    AsyncPipe,
    NgbDropdownModule,
    NgClass,
    NgComponentOutlet,
    OscrisExploreMenuComponent,
    ThemedUserMenuComponent,
    TranslateModule,
  ],
})
export class NavbarComponent extends BaseComponent {
  private readonly hiddenSectionTextKeys = new Set([
    'menu.section.browse_global',
    'menu.section.statistics',
  ]);

  ngOnInit(): void {
    super.ngOnInit();
    this.sections = this.sections.pipe(
      map((sections) => sections.filter((section) =>
        !this.hiddenSectionTextKeys.has((section.model as { text?: string }).text),
      )),
    );
  }
}
