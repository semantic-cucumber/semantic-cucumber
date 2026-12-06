import { describe, expect, it } from 'vitest';
import type { ScenarioRun } from '../../../../src/model/facts/run/execution';
import type { ScopedAct } from '../../../../src/model/facts/run/observed-run';
import { ownershipGrant } from '../../../../src/model/judgements/project/ownership-grant';

const run = (over: Partial<ScenarioRun> = {}): ScenarioRun => ({ feature: 'f.feature', scenario: 's', line: 3, status: 'passed', durationMs: 1, ...over });

const actOnSomeoneElse = (over: Partial<ScopedAct> = {}): ScopedAct => ({
  actor: 'customer',
  actorScopes: ['account-1'],
  targets: [{ resource: 'order-2', scopes: ['account-2'] }],
  status: 200,
  ...over,
});

describe('ownershipGrant, for a write on someone else’s resource', () => {
  it('is a possible leak as soon as a measured effect moved', () => {
    expect(ownershipGrant([run({ observedEffects: [{ system: 'db:t', change: { kind: 'entries', count: 1 }, samples: [] }] })], false)).toBe('possibleLeak');
  });

  it('is a possible leak also on an effect nobody asserted', () => {
    expect(ownershipGrant([run({ silentEffects: [{ system: 'db:t', change: { kind: 'moved' }, samples: [] }] as never })], false)).toBe('possibleLeak');
  });

  it('neutralises when the only measure saw nothing move', () => {
    expect(ownershipGrant([run({ measuredUnchanged: ['db:t'] })], false)).toBe('neutralised');
  });

  it('concludes nothing without a measure or a run', () => {
    expect(ownershipGrant([run()], false)).toBe('unmeasured');
    expect(ownershipGrant([], false)).toBe('unmeasured');
  });
});

describe('ownershipGrant, for a read of someone else’s resource', () => {
  it('neutralises a read whose response held nothing', () => {
    expect(ownershipGrant([run({ scopedActs: [actOnSomeoneElse({ emptyResponse: true })] })], true)).toBe('neutralised');
  });

  it('is a possible leak when the response held something, whatever moved or did not', () => {
    expect(ownershipGrant([run({ scopedActs: [actOnSomeoneElse({ emptyResponse: false })], measuredUnchanged: ['db:t'] })], true)).toBe('possibleLeak');
  });

  it('is a possible leak when one of its runs answered something, even if another answered nothing', () => {
    const runs = [run({ scopedActs: [actOnSomeoneElse({ emptyResponse: true })] }), run({ scopedActs: [actOnSomeoneElse({ emptyResponse: false })] })];

    expect(ownershipGrant(runs, true)).toBe('possibleLeak');
  });

  it('concludes nothing when no response was recorded, as for a write without a measure', () => {
    expect(ownershipGrant([], true)).toBe('unmeasured');
    expect(ownershipGrant([run()], true)).toBe('unmeasured');
    expect(ownershipGrant([run({ scopedActs: [actOnSomeoneElse()] })], true)).toBe('unmeasured');
  });

  it('reads only the response to the act on someone else’s resource, in a 2xx', () => {
    const ownRead = actOnSomeoneElse({ targets: [{ resource: 'order-1', scopes: ['account-1'] }], emptyResponse: false });
    const refused = actOnSomeoneElse({ status: 404, emptyResponse: false });

    expect(ownershipGrant([run({ scopedActs: [ownRead, refused, actOnSomeoneElse({ emptyResponse: true })] })], true)).toBe('neutralised');
  });
});
