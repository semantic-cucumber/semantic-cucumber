import { Injectable, computed, signal } from '@angular/core';
import { cookieValue, expiredSessionCookie, isMerchandiser, SESSION_COOKIE, sessionCookie, signedInFrom, type SignedIn } from '../../../common/src/session';

/**
 * The session is the token customers gave, kept in a cookie. It is read again at each navigation: the test
 * library swaps the cookie between two actors, and the app must see who is there now.
 */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly current = signal<SignedIn | null>(this.read());

  readonly signedIn = this.current.asReadonly();
  readonly isMerchandiser = computed(() => isMerchandiser(this.current()));

  refresh(): void {
    this.current.set(this.read());
  }

  token(): string | null {
    return cookieValue(document.cookie, SESSION_COOKIE);
  }

  start(token: string): void {
    document.cookie = sessionCookie(token);
    this.refresh();
  }

  end(): void {
    document.cookie = expiredSessionCookie();
    this.refresh();
  }

  private read(): SignedIn | null {
    const token = cookieValue(document.cookie, SESSION_COOKIE);
    return token === null ? null : signedInFrom(token, Date.now() / 1000);
  }
}
