import {
  ComponentFixture,
  fakeAsync,
  flush,
  TestBed,
} from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthService } from '@dspace/core/auth/auth.service';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { OscrisCvDownloadButtonComponent } from './cv-download-button.component';
import { OscrisResearcherCvService } from './researcher-cv.service';

describe('OscrisCvDownloadButtonComponent', () => {
  let fixture: ComponentFixture<OscrisCvDownloadButtonComponent>;
  let auth: jasmine.SpyObj<AuthService>;
  let cv: jasmine.SpyObj<OscrisResearcherCvService>;
  let router: jasmine.SpyObj<Router>;
  let authenticated: boolean;
  let email: string | null;

  const person: any = { name: 'Ana', item: { uuid: 'p1' } };
  const dialog = () => document.querySelector('ngb-modal-window') as HTMLElement | null;

  const click = () => {
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    flush();
    fixture.detectChanges();
    flush();
  };

  beforeEach(async () => {
    authenticated = false;
    email = null;
    auth = jasmine.createSpyObj('AuthService', ['isAuthenticated', 'getAuthenticatedUserFromStoreIfAuthenticated', 'setRedirectUrl']);
    auth.isAuthenticated.and.callFake(() => of(authenticated));
    auth.getAuthenticatedUserFromStoreIfAuthenticated.and.callFake(() => of({ email } as any));
    cv = jasmine.createSpyObj('OscrisResearcherCvService', { download: Promise.resolve() });
    router = jasmine.createSpyObj('Router', ['navigate'], { url: '/entities/person/p1' });

    await TestBed.configureTestingModule({
      imports: [OscrisCvDownloadButtonComponent, TranslateModule.forRoot()],
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: OscrisResearcherCvService, useValue: cv },
        { provide: Router, useValue: router },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(OscrisCvDownloadButtonComponent);
    fixture.componentRef.setInput('person', person);
    fixture.detectChanges();
  });

  afterEach(() => {
    (dialog()?.querySelector('.btn-close') as HTMLElement)?.click();
  });

  it('should ask anonymous visitors to log in or register, and come back to the profile', fakeAsync(() => {
    click();

    expect(cv.download).not.toHaveBeenCalled();
    expect(dialog().textContent).toContain('oscris.cv.login.title');

    (dialog().querySelector('.btn-primary') as HTMLElement).click();
    flush();
    expect(auth.setRedirectUrl).toHaveBeenCalledWith('/entities/person/p1');
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  }));

  it('should offer registration too', fakeAsync(() => {
    click();
    (dialog().querySelector('.btn-outline-primary') as HTMLElement).click();
    flush();

    expect(router.navigate).toHaveBeenCalledWith(['/register']);
  }));

  it('should refuse accounts with a free email provider', fakeAsync(() => {
    authenticated = true;
    email = 'someone@gmail.com';
    click();

    expect(cv.download).not.toHaveBeenCalled();
    expect(dialog().textContent).toContain('oscris.cv.institutional.title');
  }));

  it('should download the CV for accounts with an institutional email', fakeAsync(() => {
    authenticated = true;
    email = 'ana@intec.edu.do';
    const open = spyOn(TestBed.inject(NgbModal), 'open').and.callThrough();
    click();

    expect(cv.download).toHaveBeenCalledWith(person);
    expect(open).not.toHaveBeenCalled();
  }));

  it('should show an error when the CV cannot be generated', fakeAsync(() => {
    authenticated = true;
    email = 'ana@intec.edu.do';
    cv.download.and.returnValue(Promise.reject(new Error('boom')));
    click();

    expect(fixture.nativeElement.querySelector('.oscris-cv-error')).toBeTruthy();
  }));
});
