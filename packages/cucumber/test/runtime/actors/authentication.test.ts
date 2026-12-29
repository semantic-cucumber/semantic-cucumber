import { afterEach, describe, expect, it } from 'vitest';
import {
  Actor,
  AnonymousActor,
  HumanActor,
  type Credentials,
} from '../../../src/runtime/actors/actor';
import { identityOf } from '../../../src/runtime/actors/actor-identity';
import { ActorRegistry, ActorTypeRegistry } from '../../../src/runtime/actors/actor-registry';
import {
  authenticationOf,
  mergeCredentials,
  presentForRequest,
  recordAct,
  useSessionCapture,
} from '../../../src/runtime/actors/authentication';
import { executionLog } from '../../../src/runtime/observation/execution-log';
import { beginScenarioTrace, endScenarioTrace } from '../../../src/model/scenario-trace';

class Member extends HumanActor {
  override credentials(): Credentials {
    return { cookies: { auth: 'Member', role: this.roles.includes('admin') ? 'admin' : 'member' } };
  }
}

class TokenClient extends HumanActor {
  logins = 0;

  async authenticate(): Promise<Credentials> {
    this.logins += 1;
    return { headers: { Authorization: `Bearer ${this.roles.join(',') || 'none'}` } };
  }
}

afterEach(() => {
  useSessionCapture(undefined);
  endScenarioTrace();
  executionLog.reset();
});

describe('actor authentication', () => {
  it('presents its credentials by default, without any sentence signing it in', async () => {
    const member = new Member('member', 'member');

    expect(await authenticationOf(member).present()).toEqual({
      credentials: { cookies: { auth: 'Member', role: 'member' } },
      authenticated: true,
    });
  });

  it('presents nothing once signed out', async () => {
    const member = new Member('member', 'member');
    identityOf(member).signOut();

    expect(await authenticationOf(member).present()).toEqual({ credentials: {}, authenticated: false });
  });

  it('signs back in when said signed in again after signing out', async () => {
    const member = new Member('member', 'member');
    identityOf(member).signOut();
    authenticationOf(member).signIn();

    expect((await authenticationOf(member).present()).authenticated).toBe(true);
  });

  it('authenticates at the first act, so a role set after the signed-in Background counts', async () => {
    const client = new TokenClient('client', 'client');
    authenticationOf(client).signIn();
    identityOf(client).assignRoles(['admin']);

    const presented = await authenticationOf(client).present();

    expect(presented.credentials.headers).toEqual({ Authorization: 'Bearer admin' });
  });

  it('does not replay the sign-in when the actor acts again', async () => {
    const client = new TokenClient('client', 'client');

    await authenticationOf(client).present();
    await authenticationOf(client).present();

    expect(client.logins).toBe(1);
  });

  it('takes the captured session of a sign-in that returns nothing', async () => {
    class GestureMember extends HumanActor {
      async authenticate(): Promise<void> {}
    }
    useSessionCapture(async (connect) => {
      await connect();
      return { cookies: { auth: 'Alice' } };
    });

    const presented = await authenticationOf(new GestureMember('member', 'member')).present();

    expect(presented).toEqual({ credentials: { cookies: { auth: 'Alice' } }, authenticated: true });
  });

  it('presents an anonymous act for an actor without credentials', async () => {
    const plain = new HumanActor('visitor', 'visitor');

    expect((await authenticationOf(plain).present()).authenticated).toBe(false);
  });

  it('refuses an actor said to be signed in that presents no credentials', async () => {
    const plain = new HumanActor('visitor', 'visitor');
    authenticationOf(plain).signIn();

    await expect(authenticationOf(plain).present()).rejects.toThrow(/is said to be signed in, but presents no credentials/);
  });
});

describe('Actors.Anonymous', () => {
  it('never presents anything, even after a member signed in', async () => {
    await authenticationOf(new Member('member', 'member')).present();

    const visitor = new AnonymousActor('visitor', 'visitor');

    expect(await authenticationOf(visitor).present()).toEqual({ credentials: {}, authenticated: false });
  });

  it('refuses to be said signed in', () => {
    const visitor = new AnonymousActor('visitor', 'visitor');

    expect(() => authenticationOf(visitor).signIn()).toThrow(/Actors.Anonymous: it has no way to sign in/);
  });

  it('refuses to be extended, at construction as at declaration', () => {
    class Intruder extends AnonymousActor {}

    expect(() => new Intruder('visitor', 'visitor')).toThrow(/cannot be extended/);
    expect(() => new ActorTypeRegistry().define('visitor', Intruder)).toThrow(/cannot be extended/);
  });

  it('is declared under the name the corpus gives it', () => {
    const types = new ActorTypeRegistry();
    types.define('visitor', AnonymousActor);

    expect(new ActorRegistry(types).resolve('visitor').type).toBe('visitor');
  });
});

describe('actor declaration', () => {
  it('refuses an actor overriding signOut', () => {
    class Sneaky extends HumanActor {
      protected override signOut(): void {}
    }

    expect(() => new ActorTypeRegistry().define('member', Sneaky)).toThrow(/overrides signOut\(\)/);
  });

  it('names the declaration to add and the anonymous form for an actor never introduced', () => {
    const types = new ActorTypeRegistry();
    types.define('member', Member);

    expect(() => new ActorRegistry(types).resolve('Bob')).toThrow(/Actors\.Anonymous/);
    expect(() => new ActorRegistry(types).resolve('Bob')).toThrow(/initSemantics\(\{ actors \}\)/);
  });
});

describe('credentials that keep the former storage', () => {
  const refusal = 'Actor "member" gives storage in its credentials, which the library no longer reads. Write localStorage or sessionStorage.';
  const former = { headers: { Authorization: 'Bearer t' }, storage: { token: 't' } } as never;

  it('are refused when they are given by credentials', async () => {
    class Kept extends Actor {
      override credentials() {
        return former;
      }
    }

    await expect(authenticationOf(new Kept('member', 'member')).present()).rejects.toThrow(refusal);
  });

  it('are not looked for when authenticate returns null', async () => {
    class Signed extends Actor {
      async authenticate() {
        return null as never;
      }
    }

    expect((await authenticationOf(new Signed('member', 'member')).present()).authenticated).toBe(false);
  });

  it('are refused when authenticate returns them', async () => {
    class Kept extends Actor {
      async authenticate() {
        return former;
      }
    }

    await expect(authenticationOf(new Kept('member', 'member')).present()).rejects.toThrow(refusal);
  });
});

describe('credentials merge', () => {
  it('lets the second contribution win, key by key', () => {
    expect(
      mergeCredentials(
        { headers: { A: '1', B: '1' }, cookies: { auth: 'x' } },
        { headers: { B: '2' }, cookies: { role: 'admin' } },
      ),
    ).toEqual({ headers: { A: '1', B: '2' }, cookies: { auth: 'x', role: 'admin' } });
  });

  it('keeps no empty key', () => {
    expect(mergeCredentials({ headers: {} }, { query: '' })).toEqual({});
  });
});

it('a base actor presents nothing', async () => {
  expect((await authenticationOf(new Actor('x', 'x')).present()).authenticated).toBe(false);
});

describe('the act recorded in the run', () => {
  it('records the actor and whether it presented credentials, tied to the scenario trace', async () => {
    const traceId = beginScenarioTrace();

    await presentForRequest(new Member('member', 'member'));
    recordAct(new AnonymousActor('visitor', 'visitor'), { authenticated: false });

    expect(executionLog.snapshotActs()).toEqual([
      { traceId, actor: 'member', authenticated: true },
      { traceId, actor: 'visitor', authenticated: false },
    ]);
  });

  it('records the reason the act’s credentials were invalid', async () => {
    const traceId = beginScenarioTrace();
    const member = new Member('member', 'member');
    authenticationOf(member).invalidate('expired session');

    await presentForRequest(member);

    expect(executionLog.snapshotActs()).toEqual([{ traceId, actor: 'member', authenticated: true, invalid: 'expired session' }]);
  });

  it('forgets the reason as soon as the actor signs out', async () => {
    const member = new Member('member', 'member');
    authenticationOf(member).invalidate('expired session');
    authenticationOf(member).signOut();

    expect((await authenticationOf(member).present()).invalid).toBeUndefined();
  });

  it('records nothing outside a scenario', () => {

    recordAct(new Member('member', 'member'), { authenticated: true });

    expect(executionLog.snapshotActs()).toEqual([]);
  });
});
