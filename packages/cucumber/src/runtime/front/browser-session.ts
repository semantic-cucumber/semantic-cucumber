import { type SessionCookie, type SessionState } from '@semantic-cucumber/system';
import { optionalBrowserDriver } from '@semantic-cucumber/system/internal';
import type { Actor, Credentials } from '../actors/actor';
import { authenticationOf, type Presented, type SessionCapture } from '../actors/authentication';
import { currentObservation } from '../observation/current-observation';

export interface SessionPort {
  readSession(): Promise<SessionState>;
  applySession(session: SessionState): Promise<void>;
  removeSession(session: SessionState): Promise<void>;
}

const EMPTY: SessionState = { cookies: {}, storage: {}, sessionStorage: {} };

/**
 * The browser keeps state from one gesture to the next, unlike a request: only the library knows what it set there,
 * so only it can remove that session when another actor acts, without touching what is not a session.
 */
export class BrowserSessions {
  private applied: SessionState = EMPTY;
  // `authenticate()` gestures go through the same verbs: without this lock, each would ask again for the session of
  // the actor being signed in.
  private connecting: string | undefined;
  // The screen a sign-in failed on is taken once it stopped: it still names whose sign-in it was.
  private failedSignIn: string | undefined;
  private signIns = 0;

  constructor(
    private readonly port: () => SessionPort | undefined,
    private readonly libraryWrite: (write: () => Promise<void>) => Promise<void> = (write) => write(),
  ) {}

  /** `undefined` for a gesture of the sign-in itself, which is nobody's act. */
  async prepare(actor: Actor): Promise<Presented | undefined> {
    if (this.connecting !== undefined) return undefined;

    const presented = await authenticationOf(actor).present();
    const port = this.port();
    if (port === undefined) return presented;

    const target = sessionOf(presented.credentials);
    if (!sameSession(target, this.applied)) await this.libraryWrite(() => this.replaceSession(port, target));
    return presented;
  }

  private async replaceSession(port: SessionPort, target: SessionState): Promise<void> {
    if (!isEmptySession(this.applied)) await port.removeSession(this.applied);
    if (!isEmptySession(target)) await port.applySession(target);
    this.applied = target;
  }

  readonly capture: SessionCapture = async (connect, actor) => {
    const port = this.port();
    if (port === undefined) {
      await connect();
      return undefined;
    }

    if (!isEmptySession(this.applied)) await port.removeSession(this.applied);
    const before = await port.readSession();
    this.signIns += 1;
    this.connecting = actor;
    try {
      await this.libraryWrite(connect);
    } catch (error) {
      this.failedSignIn = actor;
      throw error;
    } finally {
      this.connecting = undefined;
    }
    const session = difference(await port.readSession(), before);
    this.applied = session;
    return credentialsOf(session);
  };

  /** While `authenticate()` runs: its pages and gestures prepare the actor, as a Given would, and belong to no act. */
  signingIn(): boolean {
    return this.connecting !== undefined;
  }

  /** Who `authenticate()` is signing in, while it runs. */
  actorSigningIn(): string | undefined {
    return this.connecting ?? this.failedSignIn;
  }

  /** How many sign-ins began, so that a gesture tells whether it played one. */
  signInsBegun(): number {
    return this.signIns;
  }

  forget(): void {
    this.applied = EMPTY;
    this.connecting = undefined;
    this.failedSignIn = undefined;
  }
}

/** One shared browser, one session set at a time. */
export const browserSessions = new BrowserSessions(optionalBrowserDriver, (write) => currentObservation.excludeLibraryWrite(write));

type Entries = Readonly<Record<string, string | SessionCookie>>;

function sessionOf(credentials: Credentials): SessionState {
  return {
    cookies: { ...(credentials.cookies ?? {}) },
    storage: { ...(credentials.storage ?? {}) },
    sessionStorage: { ...(credentials.sessionStorage ?? {}) },
  };
}

function credentialsOf(session: SessionState): Credentials {
  const sessionStorage = session.sessionStorage ?? {};
  return {
    ...(Object.keys(session.cookies).length > 0 ? { cookies: session.cookies } : {}),
    ...(Object.keys(session.storage).length > 0 ? { storage: session.storage } : {}),
    ...(Object.keys(sessionStorage).length > 0 ? { sessionStorage } : {}),
  };
}

/** An unchanged key is not part of the session. */
export function difference(after: SessionState, before: SessionState): SessionState {
  return {
    cookies: changed(after.cookies, before.cookies),
    storage: changed(after.storage, before.storage),
    sessionStorage: changed(after.sessionStorage ?? {}, before.sessionStorage ?? {}),
  };
}

function changed<E extends Entries>(next: E, previous: E): E {
  return Object.fromEntries(Object.entries(next).filter(([key, value]) => !sameValue(previous[key], value))) as E;
}

export function isEmptySession(session: SessionState): boolean {
  return [session.cookies, session.storage, session.sessionStorage ?? {}].every((entries) => Object.keys(entries).length === 0);
}

function sameSession(left: SessionState, right: SessionState): boolean {
  return (
    sameEntries(left.cookies, right.cookies) &&
    sameEntries(left.storage, right.storage) &&
    sameEntries(left.sessionStorage ?? {}, right.sessionStorage ?? {})
  );
}

function sameEntries(left: Entries, right: Entries): boolean {
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => sameValue(right[key], left[key]));
}

// A whole cookie is compared by its content: the same cookie, read twice, is two objects.
function sameValue(left: string | SessionCookie | undefined, right: string | SessionCookie | undefined): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}
