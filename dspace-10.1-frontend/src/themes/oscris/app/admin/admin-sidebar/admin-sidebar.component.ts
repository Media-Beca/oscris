import {
  AsyncPipe,
  NgClass,
  NgComponentOutlet,
} from '@angular/common';
import { Component } from '@angular/core';
import {
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import { TranslatePipe } from '@ngx-translate/core';

import { AdminSidebarComponent as BaseComponent } from '../../../../../app/admin/admin-sidebar/admin-sidebar.component';
import { BrowserOnlyPipe } from '../../../../../app/shared/utils/browser-only.pipe';

@Component({
  selector: 'ds-themed-admin-sidebar',
  templateUrl: './admin-sidebar.component.html',
  styleUrls: ['../../../../../app/admin/admin-sidebar/admin-sidebar.component.scss', './admin-sidebar.component.scss'],
  imports: [
    AsyncPipe,
    BrowserOnlyPipe,
    NgbDropdownModule,
    NgClass,
    NgComponentOutlet,
    RouterLink,
    RouterLinkActive,
    TranslatePipe,
  ],
})
export class AdminSidebarComponent extends BaseComponent {
}
