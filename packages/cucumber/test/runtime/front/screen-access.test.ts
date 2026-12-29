import { describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { AnonymousActor } from '../../../src/runtime/actors/actor';
import type { Presented } from '../../../src/runtime/actors/authentication';
import type { ActRecord } from '../../../src/model/facts/run/observed-run';
import { ScreenAccess } from '../../../src/runtime/front/screen-access';
import type { SessionPort } from '../../../src/runtime/front/browser-session';

class FakeBrowser implements SessionPort {
  localStorage: Record<string, string> = {};

  async readSession(): Promise<Adapters.SessionState> {
    return { cookies: {}, localStorage: { ...this.localStorage }, sessionStorage: {} };
  }

  async applySession(): Promise<void> {}

  async removeSession(): Promise<void> {}
}

const anonymous: Presented = { credentials: {}, authenticated: false };

const signedInThroughTheForm: ActRecord = { actor: 'visitor', authenticated: true, throughSignIn: true };

function setUp() {
  const browser = new FakeBrowser();
  const screen = new ScreenAccess(() => browser);
  return { browser, screen, visitor: new AnonymousActor('visitor', 'visitor') };
}

describe('ScreenAccess', () => {
  it('says who acts on the screen and as what, from the gesture that presented it', async () => {
    const { screen, visitor } = setUp();
    expect(screen.actingNow()).toBeUndefined();

    await screen.gesture(visitor, anonymous);

    expect(screen.actingNow()).toEqual<ActRecord>({ actor: 'visitor', authenticated: false });
  });

  // Signed in by a sign-in under test, the actor is nobody the corpus declared: its pages count in no access context.
  it('takes a visitor for signed in through the form once a sign-in it played left a session the application placed', async () => {
    const { browser, screen, visitor } = setUp();
    await screen.beginSignIn(visitor);
    await screen.gesture(visitor, anonymous);
    browser.localStorage.token = 'token-of-alice';

    await screen.settle();

    expect(screen.actingNow()).toEqual(signedInThroughTheForm);
  });

  it('keeps the visitor signed in through the form for its next gestures, though it presents nothing itself', async () => {
    const { browser, screen, visitor } = setUp();
    await screen.beginSignIn(visitor);
    browser.localStorage.token = 'token-of-alice';

    await screen.gesture(visitor, anonymous);

    expect(screen.actingNow()).toEqual(signedInThroughTheForm);
  });

  it('leaves a visitor anonymous when its sign-in placed nothing, a refused password', async () => {
    const { screen, visitor } = setUp();
    await screen.beginSignIn(visitor);
    await screen.gesture(visitor, anonymous);

    await screen.settle();

    expect(screen.actingNow()).toEqual<ActRecord>({ actor: 'visitor', authenticated: false });
  });

  // What was there before the sign-in is the app's or another actor's: only what it adds is a session.
  it('does not take what was in the browser before the sign-in for a session', async () => {
    const { browser, screen, visitor } = setUp();
    browser.localStorage.cart = '2 items';
    await screen.beginSignIn(visitor);
    await screen.gesture(visitor, anonymous);

    await screen.settle();

    expect(screen.actingNow()).toEqual<ActRecord>({ actor: 'visitor', authenticated: false });
  });

  it('forgets who acted and who signed in between two scenarios', async () => {
    const { browser, screen, visitor } = setUp();
    await screen.beginSignIn(visitor);
    browser.localStorage.token = 'token-of-alice';
    await screen.gesture(visitor, anonymous);

    screen.forget();

    expect(screen.actingNow()).toBeUndefined();
    await screen.gesture(visitor, anonymous);
    expect(screen.actingNow()).toEqual<ActRecord>({ actor: 'visitor', authenticated: false });
  });

  it('measures nothing without a browser to read', async () => {
    const screen = new ScreenAccess(() => undefined);
    const visitor = new AnonymousActor('visitor', 'visitor');

    await screen.beginSignIn(visitor);
    await screen.gesture(visitor, anonymous);

    expect(screen.actingNow()).toEqual<ActRecord>({ actor: 'visitor', authenticated: false });
  });
});
