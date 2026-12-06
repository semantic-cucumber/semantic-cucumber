import { signal } from './core';
import { cookieValue, expiredSessionCookie, SESSION_COOKIE, sessionCookie, signedInFrom, type SignedIn } from '../../common/src/session';

// Read again at each navigation: the test library swaps the cookie between two actors.
function read(): SignedIn | null {
  const token = cookieValue(document.cookie, SESSION_COOKIE);
  return token === null ? null : signedInFrom(token, Date.now() / 1000);
}

export const session = {
  signedIn: signal<SignedIn | null>(read()),

  refresh(): void {
    this.signedIn.set(read());
  },

  token(): string | null {
    return cookieValue(document.cookie, SESSION_COOKIE);
  },

  start(token: string): void {
    document.cookie = sessionCookie(token);
    this.refresh();
  },

  end(): void {
    document.cookie = expiredSessionCookie();
    this.refresh();
  },
};
