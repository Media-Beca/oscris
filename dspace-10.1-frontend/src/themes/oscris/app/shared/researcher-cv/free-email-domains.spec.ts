import {
  emailDomain,
  isInstitutionalEmail,
} from './free-email-domains';

describe('isInstitutionalEmail', () => {
  it('should accept university, research and government domains', () => {
    expect(isInstitutionalEmail('ana@intec.edu.do')).toBeTrue();
    expect(isInstitutionalEmail('j.perez@uwi.edu')).toBeTrue();
    expect(isInstitutionalEmail('info@cigb.edu.cu')).toBeTrue();
    expect(isInstitutionalEmail('someone@minsalud.gob.do')).toBeTrue();
    expect(isInstitutionalEmail('Researcher@UPR.EDU')).toBeTrue();
  });

  it('should reject free and disposable providers, also in uppercase or subdomains', () => {
    expect(isInstitutionalEmail('someone@gmail.com')).toBeFalse();
    expect(isInstitutionalEmail('SOMEONE@Hotmail.com')).toBeFalse();
    expect(isInstitutionalEmail('someone@mail.yahoo.com')).toBeFalse();
    expect(isInstitutionalEmail('bot@mailinator.com')).toBeFalse();
    expect(isInstitutionalEmail('x@proton.me')).toBeFalse();
  });

  it('should reject values that are not an email', () => {
    expect(isInstitutionalEmail(null)).toBeFalse();
    expect(isInstitutionalEmail('')).toBeFalse();
    expect(isInstitutionalEmail('no-at-sign.edu')).toBeFalse();
    expect(isInstitutionalEmail('a@localhost')).toBeFalse();
  });

  it('should extract the domain in lowercase', () => {
    expect(emailDomain(' Ana@INTEC.edu.do ')).toBe('intec.edu.do');
    expect(emailDomain('bad')).toBeNull();
  });
});
