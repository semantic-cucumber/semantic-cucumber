import type { BrowserContext } from '@playwright/test';
import type { SessionCookie } from '@semantic-cucumber/system';

type PlaywrightCookie = Awaited<ReturnType<BrowserContext['cookies']>>[number];
type PlaywrightCookieToAdd = Parameters<BrowserContext['addCookies']>[0][number];

/** A cookie Playwright read, kept whole: the identity provider's lives on its own domain and path. */
export function sessionCookieOf(cookie: PlaywrightCookie): SessionCookie {
  return {
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path,
    ...(cookie.expires === -1 ? {} : { expires: cookie.expires }),
    httpOnly: cookie.httpOnly,
    secure: cookie.secure,
    sameSite: cookie.sameSite,
  };
}

/** A session's cookie as Playwright adds it: one without a domain belongs to the application's address. */
export function playwrightCookieOf(name: string, cookie: string | SessionCookie, baseUrl: string): PlaywrightCookieToAdd {
  if (typeof cookie === 'string' || cookie.domain === undefined) {
    return { name, value: typeof cookie === 'string' ? cookie : cookie.value, url: baseUrl };
  }
  return { name, ...cookie, domain: cookie.domain, path: cookie.path ?? '/' };
}
