/**
 * Proveedores de correo gratuito o desechable. Para descargar el CV de un investigador hace falta una cuenta con
 * correo institucional: se acepta cualquier dominio que no esté aquí (universidades, centros de investigación,
 * gobiernos, organismos), así no hay que mantener una lista de dominios aprobados.
 * Se comparan el dominio y sus dominios padre: "mail.yahoo.com" cuenta como "yahoo.com".
 */
export const FREE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  // Grandes proveedores
  'gmail.com', 'googlemail.com',
  'hotmail.com', 'hotmail.es', 'hotmail.fr', 'hotmail.co.uk', 'hotmail.it', 'hotmail.de',
  'outlook.com', 'outlook.es', 'outlook.fr', 'live.com', 'live.com.mx', 'live.fr', 'live.co.uk', 'msn.com', 'passport.com',
  'yahoo.com', 'yahoo.es', 'yahoo.fr', 'yahoo.co.uk', 'yahoo.com.mx', 'yahoo.com.ar', 'yahoo.com.br', 'ymail.com', 'rocketmail.com',
  'aol.com', 'aim.com',
  'icloud.com', 'me.com', 'mac.com',
  'proton.me', 'protonmail.com', 'protonmail.ch', 'pm.me', 'tuta.io', 'tutanota.com', 'tutanota.de', 'tutamail.com',
  'zoho.com', 'zohomail.com', 'gmx.com', 'gmx.net', 'gmx.de', 'gmx.es', 'mail.com', 'email.com', 'web.de',
  'yandex.com', 'yandex.ru', 'mail.ru', 'inbox.ru', 'list.ru', 'bk.ru', 'rambler.ru',
  'qq.com', '163.com', '126.com', 'sina.com', 'sohu.com', 'yeah.net', 'aliyun.com',
  'naver.com', 'daum.net', 'hanmail.net',
  'fastmail.com', 'hushmail.com', 'mailfence.com', 'posteo.de', 'runbox.com', 'disroot.org', 'riseup.net',
  'libero.it', 'virgilio.it', 'orange.fr', 'free.fr', 'laposte.net', 'sfr.fr', 'wanadoo.fr', 't-online.de',
  'terra.com', 'terra.com.br', 'uol.com.br', 'bol.com.br', 'ig.com.br', 'prodigy.net.mx',
  'rediffmail.com', 'btinternet.com', 'sky.com', 'comcast.net', 'verizon.net', 'att.net', 'sbcglobal.net', 'cox.net',
  // Correo temporal o desechable
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', 'grr.la', '10minutemail.com',
  'temp-mail.org', 'tempmail.com', 'tempmail.net', 'throwawaymail.com', 'yopmail.com', 'yopmail.fr', 'trashmail.com',
  'getnada.com', 'dispostable.com', 'maildrop.cc', 'mintemail.com', 'mohmal.com', 'emailondeck.com', 'fakeinbox.com',
  'spamgourmet.com', 'mailnesia.com', 'mytemp.email', 'tempail.com', 'burnermail.io', 'duck.com', 'simplelogin.com',
  'anonaddy.me', 'addy.io', 'relay.firefox.com', 'mozmail.com',
]);

/** Dominio del correo en minúsculas, o null si no parece un correo */
export function emailDomain(email: string | null | undefined): string | null {
  const domain = email?.trim().toLowerCase().match(/^[^@\s]+@([^@\s]+\.[^@\s]+)$/)?.[1];
  return domain ?? null;
}

/** true si el correo no es de un proveedor gratuito ni desechable (ni de un subdominio suyo) */
export function isInstitutionalEmail(email: string | null | undefined): boolean {
  const domain = emailDomain(email);
  if (!domain) {
    return false;
  }
  const labels = domain.split('.');
  for (let i = 0; i < labels.length - 1; i++) {
    if (FREE_EMAIL_DOMAINS.has(labels.slice(i).join('.'))) {
      return false;
    }
  }
  return true;
}
