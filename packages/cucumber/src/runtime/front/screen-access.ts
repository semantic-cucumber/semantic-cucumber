import { optionalBrowserDriver } from '@semantic-cucumber/system/internal';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { ActRecord } from '../../model/facts/run/observed-run';
import type { Actor } from '../actors/actor';
import type { Presented } from '../actors/authentication';
import { browserSessions, difference, isEmptySession, type SessionPort } from './browser-session';
import { browserLocales } from './browser-locale';

/**
 * Who acts on the screen and as what, gesture by gesture: a page counts in the access context it was reached in. A
 * visitor who signs in by the form presents nothing of its own, yet the application then treats it as signed in, as
 * someone the corpus never declared. Only a use case declared `login` opens that change, never a stored key guessed
 * to be a session: a cart kept in the browser would pass for one.
 */
export class ScreenAccess {
  private acting: { readonly actor: Actor; readonly act: ActRecord } | undefined;
  private signingIn: { readonly actor: Actor; readonly before: Adapters.SessionState } | undefined;
  private signedIn = new WeakSet<Actor>();

  constructor(private readonly port: () => SessionPort | undefined) {}

  async beginSignIn(actor: Actor): Promise<void> {
    const port = this.port();
    if (port === undefined) return;
    this.signingIn = { actor, before: await port.readSession() };
  }

  async gesture(actor: Actor, presented: Presented): Promise<void> {
    await this.settle();
    this.acting = { actor, act: this.signedIn.has(actor) && !presented.authenticated ? throughSignIn(actor) : actOf(actor, presented) };
  }

  // The application places its session when the sign-in answers, often after the use case's last gesture.
  async settle(): Promise<void> {
    const port = this.port();
    if (this.signingIn === undefined || port === undefined) return;
    const { actor, before } = this.signingIn;
    if (isEmptySession(difference(await port.readSession(), before))) return;
    this.signingIn = undefined;
    this.signedIn.add(actor);
    if (this.acting?.actor === actor && !this.acting.act.authenticated) this.acting = { actor, act: throughSignIn(actor) };
  }

  actingNow(): ActRecord | undefined {
    return this.acting?.act;
  }

  forget(): void {
    this.acting = undefined;
    this.signingIn = undefined;
    this.signedIn = new WeakSet();
  }
}

function throughSignIn(actor: Actor): ActRecord {
  return { actor: actor.type, authenticated: true, throughSignIn: true };
}

function actOf(actor: Actor, presented: Presented): ActRecord {
  return { actor: actor.type, authenticated: presented.authenticated, ...(presented.invalid === undefined ? {} : { invalid: presented.invalid }) };
}

/** One shared browser, one screen; a client that cannot read the session leaves the sign-in unmeasured. */
export const screenAccess = new ScreenAccess(() => {
  const driver = optionalBrowserDriver();
  return driver?.readsSession() === true ? driver : undefined;
});

/** The browser outlives the scenario: what the library knows of its session must not. */
export function forgetTheScreen(): void {
  browserSessions.forget();
  browserLocales.forget();
  screenAccess.forget();
}
