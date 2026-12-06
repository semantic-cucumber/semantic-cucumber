import { describe, expect, it } from 'vitest';
import { replayTolerant } from './replay-tolerance';

describe('the screens of a replayed run, compared with those of the frozen one', () => {
  it('leave out where an element was drawn in a capture, which moves from one load of the page to the next', () => {
    expect(replayTolerant({ found: [{ name: 'cart button', shot: { file: 'cart.png', box: { x: 1078.2, y: 250.9 } } }] })).toEqual({
      found: [{ name: 'cart button', shot: { file: 'cart.png' } }],
    });
  });

  it('read the calls a front makes on its own as a set of routes, whatever their order and how many times each arrived', () => {
    const played = { staticCalls: { title: { key: 'calls', params: { count: 5 } }, calls: [{ line: 'GET /orders', times: { params: { count: 3 } } }, { line: 'GET /cart' }] } };
    const replayed = { staticCalls: { title: { key: 'calls', params: { count: 2 } }, calls: [{ line: 'GET /cart' }, { line: 'GET /orders', times: { params: { count: 1 } } }] } };

    expect(replayTolerant(replayed)).toEqual(replayTolerant(played));
  });

  it('still tell a route the front called on one run only', () => {
    const played = { undeclaredCalls: [{ path: '/orders' }, { path: '/cart' }] };
    const replayed = { undeclaredCalls: [{ path: '/cart' }] };

    expect(replayTolerant(replayed)).not.toEqual(replayTolerant(played));
  });

  it('still tell a body sent to a stub that differs from one run to the other', () => {
    const played = { staticCalls: { calls: [{ line: 'POST /mailer/messages', payloads: [{ samples: ['{"to":"alice"}'] }] }] } };
    const replayed = { staticCalls: { calls: [{ line: 'POST /mailer/messages', payloads: [{ samples: ['{"to":"bob"}'] }] }] } };

    expect(replayTolerant(replayed)).not.toEqual(replayTolerant(played));
  });

  it('read the bodies of a call as a set, whatever how many times the same one was sent', () => {
    const played = { staticCalls: { calls: [{ line: 'GET /cart', payloads: [{ samples: ['{}', '{}', '{}'] }] }] } };
    const replayed = { staticCalls: { calls: [{ line: 'GET /cart', payloads: [{ samples: ['{}'] }] }] } };

    expect(replayTolerant(replayed)).toEqual(replayTolerant(played));
  });

  it('mask what a front draws anew at each load in the address or the form it sends: the OAuth exchange, a session id', () => {
    const sent = (state: string, verifier: string) => ({
      staticCalls: { calls: [{ line: 'POST /token', payloads: [{ samples: [`{"url":"/auth?state=${state}&client_id=shop","bodyText":"code_verifier=${verifier}&grant_type=code"}`] }] }] },
    });

    expect(replayTolerant(sent('a1b2', 'x9y8'))).toEqual(replayTolerant(sent('c3d4', 'z7w6')));
    expect(JSON.stringify(replayTolerant(sent('a1b2', 'x9y8')))).toContain('client_id=shop');
  });

  it('keep the counts and the order of everything else', () => {
    const cases = { cases: [{ kind: 'nominal', count: 2 }, { kind: 'forbidden', count: 1 }] };

    expect(replayTolerant(cases)).toEqual(cases);
  });
});
