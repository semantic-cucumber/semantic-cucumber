import type { Actor, Credentials } from './actor';
import { identityOf } from './actor-identity';
import { executionLog } from '../observation/execution-log';
import { currentScenarioTraceId } from '../../model/scenario-trace';

/** `authenticated` is observed, never declared: an actor is authenticated only if it presents something. */
export interface Presented {
  readonly credentials: Credentials;
  readonly authenticated: boolean;
  /** The reason given by `ActorHasInvalidCredentials`, when what is presented was damaged on purpose. */
  readonly invalid?: string;
}

/**
 * Plays a sign-in that goes through the application and captures what it set. Plugged by the browser mechanics;
 * without it, an `authenticate()` that returns nothing yields no credentials. `undefined` when there is no browser to
 * look into.
 */
export type SessionCapture = (connect: () => Promise<void>, actor: string) => Promise<Credentials | undefined>;

let capture: SessionCapture | undefined;

/** `undefined` removes it (tests). */
export function useSessionCapture(next: SessionCapture | undefined): void {
  capture = next;
}

/**
 * Held outside the actor: the corpus writes how to sign in, the library holds what is presented, so a subclass cannot
 * fake it by overriding a field.
 */
class ActorAuthentication {
  private signedOut = false;
  private declaredSignedIn = false;
  private invalidReason: string | undefined;
  // Memoized: authentication happens once per scenario, lazily at the first act, and re-applying does not replay it.
  private obtained: Promise<Credentials> | undefined;

  constructor(private readonly actor: Actor) {}

  /** `Given.ActorSignedIn`: marks the intent only, authentication stays lazy. */
  signIn(): void {
    if (isAnonymous(this.actor)) throw anonymousCannotSignIn(this.actor.name);
    this.signedOut = false;
    this.declaredSignedIn = true;
    this.invalidReason = undefined;
  }

  signOut(): void {
    this.signedOut = true;
    this.declaredSignedIn = false;
    this.invalidReason = undefined;
  }

  /** `Given.ActorHasInvalidCredentials`: what the actor presents was damaged, for this reason. */
  invalidate(reason: string): void {
    this.invalidReason = reason;
  }

  async present(): Promise<Presented> {
    if (this.signedOut) return { credentials: {}, authenticated: false };

    const declared = refuseFormerStorage(this.actor, identityOf(this.actor).credentials());
    const credentials = mergeCredentials(declared, await this.obtain());
    const authenticated = presentsSomething(credentials);
    if (this.declaredSignedIn && !authenticated) throw signedInWithoutCredentials(this.actor.name);

    return authenticated && this.invalidReason !== undefined
      ? { credentials, authenticated, invalid: this.invalidReason }
      : { credentials, authenticated };
  }

  private obtain(): Promise<Credentials> {
    this.obtained ??= this.connect();
    return this.obtained;
  }

  private async connect(): Promise<Credentials> {
    const authenticate = identityOf(this.actor).authenticate?.bind(this.actor);
    if (authenticate === undefined) return {};

    // A sign-in that returns credentials (a `/token` token) is enough; one made of gestures returns nothing, and what
    // counts is its effect on the browser.
    let returned: Credentials | undefined;
    const run = async (): Promise<void> => {
      returned = refuseFormerStorage(this.actor, (await authenticate()) as Credentials | undefined);
    };
    const captured = capture === undefined ? (await run(), undefined) : await capture(run, this.actor.name);
    const credentials = mergeCredentials(captured ?? {}, returned ?? {});
    if (captured !== undefined && !presentsSomething(credentials)) throw signInLeftNothingVisible(this.actor.name);
    return credentials;
  }
}

// `storage` became `localStorage` and `sessionStorage`: kept, it was dropped, and the front opened without its token.
function refuseFormerStorage<Given extends Credentials | undefined>(actor: Actor, credentials: Given): Given {
  if (!credentials || !('storage' in credentials)) return credentials;
  throw new Error(`Actor "${actor.name}" gives storage in its credentials, which the library no longer reads. Write localStorage or sessionStorage.`);
}

/** Marks `Actors.Anonymous`. A symbol, not `instanceof`: this module and `actor.ts` reference each other. */
export const ANONYMOUS: unique symbol = Symbol.for('semantic-cucumber.anonymous');

function isAnonymous(actor: Actor): boolean {
  return (actor as unknown as Record<symbol, unknown>)[ANONYMOUS] === true;
}

const authentications = new WeakMap<Actor, ActorAuthentication>();

export function authenticationOf(actor: Actor): ActorAuthentication {
  const known = authentications.get(actor);
  if (known !== undefined) return known;

  const created = new ActorAuthentication(actor);
  authentications.set(actor, created);
  return created;
}

export function recordAct(actor: Actor, presented: Pick<Presented, 'authenticated' | 'invalid'>): void {
  const traceId = currentScenarioTraceId();
  if (traceId === undefined) return;
  executionLog.recordAct(traceId, {
    actor: actor.type,
    authenticated: presented.authenticated,
    ...(presented.invalid === undefined ? {} : { invalid: presented.invalid }),
  });
}

export async function presentForRequest(actor: Actor): Promise<Presented> {
  const presented = await authenticationOf(actor).present();
  recordAct(actor, presented);
  return presented;
}

/** The second wins, key by key. */
export function mergeCredentials(base: Credentials, over: Credentials): Credentials {
  const headers = { ...(base.headers ?? {}), ...(over.headers ?? {}) };
  const cookies = { ...(base.cookies ?? {}), ...(over.cookies ?? {}) };
  const localStorage = { ...(base.localStorage ?? {}), ...(over.localStorage ?? {}) };
  const sessionStorage = { ...(base.sessionStorage ?? {}), ...(over.sessionStorage ?? {}) };
  const query = over.query ?? base.query;
  return {
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
    ...(Object.keys(cookies).length > 0 ? { cookies } : {}),
    ...(Object.keys(localStorage).length > 0 ? { localStorage } : {}),
    ...(Object.keys(sessionStorage).length > 0 ? { sessionStorage } : {}),
    ...(query !== undefined && query !== '' ? { query } : {}),
  };
}

function presentsSomething(credentials: Credentials): boolean {
  return (
    Object.keys(credentials.headers ?? {}).length > 0 ||
    Object.keys(credentials.cookies ?? {}).length > 0 ||
    Object.keys(credentials.localStorage ?? {}).length > 0 ||
    Object.keys(credentials.sessionStorage ?? {}).length > 0 ||
    (credentials.query ?? '') !== ''
  );
}

function anonymousCannotSignIn(name: string): Error {
  return new Error(
    `"${name}" is declared as Actors.Anonymous: it has no way to sign in. ` +
      'For a user who signs in, declare an actor that provides credentials() or authenticate().',
  );
}

// Calling the act anonymous would fill the report's anonymous column with an access nobody tested.
function signInLeftNothingVisible(name: string): Error {
  return new Error(
    `"${name}" signed in through the application, but its sign-in left nothing the library could see in the browser: ` +
      'no cookie, no storage entry set or changed. Three causes are possible. Its session was already there, as with ' +
      "a reset() that keeps the previous scenario's session, and the browser must be cleared between scenarios. The " +
      'application keeps it where the library does not look, in memory or in IndexedDB, and credentials() must present ' +
      'it. Or authenticate() returned before the sign-in ended, as when the application redirects to its identity ' +
      'provider once started, and it must end with await this.waitFor(…) on an element only a signed-in user sees.',
  );
}

function signedInWithoutCredentials(name: string): Error {
  return new Error(
    `"${name}" is said to be signed in, but presents no credentials: neither a non-empty ` +
      'credentials(), nor an authenticate() that produces some. Override one of them on its class.',
  );
}
