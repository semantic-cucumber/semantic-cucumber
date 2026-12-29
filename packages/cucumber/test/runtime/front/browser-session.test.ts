import { afterEach, describe, expect, it } from 'vitest';
import type { SessionCookie } from '@semantic-cucumber/system';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { AnonymousActor, HumanActor, type Credentials } from '../../../src/runtime/actors/actor';
import { identityOf } from '../../../src/runtime/actors/actor-identity';
import { authenticationOf, useSessionCapture } from '../../../src/runtime/actors/authentication';
import { BrowserSessions, difference, type SessionPort } from '../../../src/runtime/front/browser-session';

class FakeBrowser implements SessionPort {
  cookies: Record<string, string | SessionCookie> = {};
  localStorage: Record<string, string> = {};
  sessionStorage: Record<string, string> = {};

  async readSession(): Promise<Adapters.SessionState> {
    return { cookies: { ...this.cookies }, localStorage: { ...this.localStorage }, sessionStorage: { ...this.sessionStorage } };
  }

  async applySession(session: Adapters.SessionState): Promise<void> {
    Object.assign(this.cookies, session.cookies);
    Object.assign(this.localStorage, session.localStorage);
    Object.assign(this.sessionStorage, session.sessionStorage);
  }

  async removeSession(session: Adapters.SessionState): Promise<void> {
    for (const name of Object.keys(session.cookies)) delete this.cookies[name];
    for (const key of Object.keys(session.localStorage)) delete this.localStorage[key];
    for (const key of Object.keys(session.sessionStorage ?? {})) delete this.sessionStorage[key];
  }
}

class Member extends HumanActor {
  override credentials(): Credentials {
    return { cookies: { auth: 'Member', role: 'member' } };
  }
}

function setUp() {
  const browser = new FakeBrowser();
  const sessions = new BrowserSessions(() => browser);
  useSessionCapture(sessions.capture);
  return { browser, sessions };
}

afterEach(() => useSessionCapture(undefined));

describe('the actor’s session in the browser', () => {
  it('arrives with the local and session storage the credentials of the actor declare', async () => {
    const { browser, sessions } = setUp();
    class Returning extends HumanActor {
      override credentials(): Credentials {
        return { localStorage: { theme: 'dark' }, sessionStorage: { cartId: '42' } };
      }
    }

    await sessions.prepare(new Returning('member', 'member'));

    expect(browser.localStorage).toEqual({ theme: 'dark' });
    expect(browser.sessionStorage).toEqual({ cartId: '42' });
  });

  it('sets the session of the acting actor', async () => {
    const { browser, sessions } = setUp();

    expect((await sessions.prepare(new Member('member', 'member')))?.authenticated).toBe(true);
    expect(browser.cookies).toEqual({ auth: 'Member', role: 'member' });
  });

  it('sets and removes sessions as writes of the library, which the act does not own', async () => {
    const browser = new FakeBrowser();
    const writtenByTheLibrary: string[] = [];
    const sessions = new BrowserSessions(
      () => browser,
      async (write) => {
        await write();
        writtenByTheLibrary.push(JSON.stringify(browser.cookies));
      },
    );

    await sessions.prepare(new Member('member', 'member'));
    await sessions.prepare(new AnonymousActor('visitor', 'visitor'));

    expect(writtenByTheLibrary).toEqual([JSON.stringify({ auth: 'Member', role: 'member' }), JSON.stringify({})]);
  });

  it('removes the member’s session when an anonymous actor acts, and keeps the preference', async () => {
    const { browser, sessions } = setUp();
    browser.cookies.theme = 'dark';
    await sessions.prepare(new Member('member', 'member'));

    const { authenticated } = (await sessions.prepare(new AnonymousActor('visitor', 'visitor'))) ?? {};

    expect(authenticated).toBe(false);
    expect(browser.cookies).toEqual({ theme: 'dark' });
  });

  it('sets no session for an actor without credentials, even after a signed-in member', async () => {
    const { browser, sessions } = setUp();
    await sessions.prepare(new Member('member', 'member'));

    await sessions.prepare(new HumanActor('guest', 'guest'));

    expect(browser.cookies).toEqual({});
  });

  it('reapplies the member’s session when it acts again', async () => {
    const { browser, sessions } = setUp();
    const member = new Member('member', 'member');
    await sessions.prepare(member);
    await sessions.prepare(new AnonymousActor('visitor', 'visitor'));

    await sessions.prepare(member);

    expect(browser.cookies).toEqual({ auth: 'Member', role: 'member' });
  });

  it('makes the act after a signOut anonymous, following a signed-in Background', async () => {
    const { browser, sessions } = setUp();
    const member = new Member('member', 'member');
    authenticationOf(member).signIn();
    await sessions.prepare(member);

    identityOf(member).signOut();

    expect((await sessions.prepare(member))?.authenticated).toBe(false);
    expect(browser.cookies).toEqual({});
  });

  describe('a sign-in that goes through the application', () => {
    class GestureMember extends HumanActor {
      logins = 0;
      constructor(
        name: string,
        type: string,
        private readonly browser: FakeBrowser,
        private readonly sessions: BrowserSessions,
      ) {
        super(name, type);
      }

      async authenticate(): Promise<void> {
        this.logins += 1;
        // A gesture of the sign-in itself: it must not ask for the session again.
        await this.sessions.prepare(this);
        this.browser.cookies.auth = 'Alice';
        this.browser.localStorage.token = 'jwt';
      }
    }

    it('captures the session difference it produced', async () => {
      const { browser, sessions } = setUp();
      browser.cookies.theme = 'dark';
      const alice = new GestureMember('Alice', 'member', browser, sessions);

      expect((await sessions.prepare(alice))?.authenticated).toBe(true);
      expect(await authenticationOf(alice).present()).toEqual({
        credentials: { cookies: { auth: 'Alice' }, localStorage: { token: 'jwt' } },
        authenticated: true,
      });
    });

    // What the sign-in writes in the browser is the actor's session, put there by the library: no effect of the act.
    it('plays the sign-in as a write of the library, and says who is signing in while authenticate() runs', async () => {
      const browser = new FakeBrowser();
      const writtenByTheLibrary: string[] = [];
      const sessions = new BrowserSessions(
        () => browser,
        async (write) => {
          await write();
          writtenByTheLibrary.push(JSON.stringify(browser.cookies));
        },
      );
      useSessionCapture(sessions.capture);
      const signingInDuring: (string | undefined)[] = [];
      class SigningInMember extends HumanActor {
        async authenticate(): Promise<void> {
          signingInDuring.push(sessions.actorSigningIn());
          browser.cookies.auth = 'Alice';
        }
      }

      await sessions.prepare(new SigningInMember('Alice', 'member'));

      expect(writtenByTheLibrary).toEqual([JSON.stringify({ auth: 'Alice' })]);
      expect(signingInDuring).toEqual(['Alice']);
      expect(sessions.actorSigningIn()).toBeUndefined();
    });

    // The screen a sign-in failed on is taken after it stopped: it must still say whose sign-in it was.
    it('still says who was signing in once the sign-in failed, until the next scenario', async () => {
      const browser = new FakeBrowser();
      const sessions = new BrowserSessions(() => browser);
      useSessionCapture(sessions.capture);
      class FailingMember extends HumanActor {
        async authenticate(): Promise<void> {
          throw new Error('the identity provider did not answer');
        }
      }

      await expect(sessions.prepare(new FailingMember('Alice', 'member'))).rejects.toThrow(/did not answer/);
      const afterTheFailure = sessions.actorSigningIn();
      sessions.forget();

      expect([afterTheFailure, sessions.actorSigningIn(), sessions.signingIn()]).toEqual(['Alice', undefined, false]);
    });

    it('refuses to call the actor anonymous when its sign-in finds its session already in the browser', async () => {
      const { browser, sessions } = setUp();
      browser.cookies.auth = 'Alice';
      browser.localStorage.token = 'jwt';
      const alice = new GestureMember('Alice', 'member', browser, sessions);

      await expect(sessions.prepare(alice)).rejects.toThrow(/"Alice" signed in.*nothing the library could see/s);
    });

    it('runs on a browser cleared of the previous session', async () => {
      const { browser, sessions } = setUp();
      await sessions.prepare(new Member('member', 'member'));
      const alice = new GestureMember('Alice', 'member', browser, sessions);

      await sessions.prepare(alice);

      expect(browser.cookies).toEqual({ auth: 'Alice' });
    });

    // MSAL and oidc-client-ts keep their tokens in sessionStorage, and the identity provider's cookie lives on its own
    // domain.
    class OidcMember extends HumanActor {
      constructor(
        name: string,
        type: string,
        private readonly browser: FakeBrowser,
      ) {
        super(name, type);
      }

      async authenticate(): Promise<void> {
        this.browser.sessionStorage['oidc.user'] = `${this.name}-token`;
        this.browser.cookies.sso = { value: `${this.name}-sso`, domain: 'idp.example', path: '/', httpOnly: true, secure: true };
      }
    }

    it('captures what it stores in sessionStorage, and its cookies with their attributes', async () => {
      const { browser, sessions } = setUp();
      const alice = new OidcMember('Alice', 'member', browser);

      await sessions.prepare(alice);

      expect(await authenticationOf(alice).present()).toEqual({
        credentials: {
          cookies: { sso: { value: 'Alice-sso', domain: 'idp.example', path: '/', httpOnly: true, secure: true } },
          sessionStorage: { 'oidc.user': 'Alice-token' },
        },
        authenticated: true,
      });
    });

    it('removes the sessionStorage session when another actor acts, and restores it on return', async () => {
      const { browser, sessions } = setUp();
      const alice = new OidcMember('Alice', 'member', browser);
      const carol = new OidcMember('Carol', 'member', browser);
      await sessions.prepare(alice);

      await sessions.prepare(carol);
      expect(browser.sessionStorage).toEqual({ 'oidc.user': 'Carol-token' });

      await sessions.prepare(alice);
      expect(browser.sessionStorage).toEqual({ 'oidc.user': 'Alice-token' });
      expect(browser.cookies).toEqual({ sso: { value: 'Alice-sso', domain: 'idp.example', path: '/', httpOnly: true, secure: true } });
    });

    it('does not replay the login when the actor comes back after another', async () => {
      const { browser, sessions } = setUp();
      const alice = new GestureMember('Alice', 'member', browser, sessions);
      await sessions.prepare(alice);
      await sessions.prepare(new AnonymousActor('visitor', 'visitor'));

      await sessions.prepare(alice);

      expect(alice.logins).toBe(1);
      expect(browser.cookies).toEqual({ auth: 'Alice' });
      expect(browser.localStorage).toEqual({ token: 'jwt' });
    });
  });

  it('forgets the session set at the next scenario', async () => {
    const { browser, sessions } = setUp();
    await sessions.prepare(new Member('member', 'member'));
    browser.cookies = {};
    sessions.forget();

    await sessions.prepare(new AnonymousActor('visitor', 'visitor'));

    expect(browser.cookies).toEqual({});
  });

  it('leaves the browser alone while no actor presents a session', async () => {
    const sessions = new BrowserSessions(() => ({
      readSession: () => Promise.reject(new Error('non implémenté')),
      applySession: () => Promise.reject(new Error('non implémenté')),
      removeSession: () => Promise.reject(new Error('non implémenté')),
    }));

    expect((await sessions.prepare(new AnonymousActor('visitor', 'visitor')))?.authenticated).toBe(false);
  });
});

describe('the session difference', () => {
  it('compares a full cookie by its content, and keeps the sessionStorage set', () => {
    const sso = { value: 'Alice-sso', domain: 'idp.example', path: '/' };
    expect(
      difference(
        { cookies: { sso: { ...sso }, theme: 'dark' }, localStorage: {}, sessionStorage: { 'oidc.user': 'token' } },
        { cookies: { sso, theme: 'dark' }, localStorage: {}, sessionStorage: {} },
      ),
    ).toEqual({ cookies: {}, localStorage: {}, sessionStorage: { 'oidc.user': 'token' } });
  });

  it('keeps only what is set or changed', () => {

    expect(
      difference(
        { cookies: { theme: 'dark', auth: 'Alice' }, localStorage: { token: 'new' } },
        { cookies: { theme: 'dark' }, localStorage: { token: 'old' } },
      ),
    ).toEqual({ cookies: { auth: 'Alice' }, localStorage: { token: 'new' }, sessionStorage: {} });
  });
});
