import { describe, expect, it } from 'vitest';

import { operationMocksOf, stepReaches } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/apis/api-view';

const reserve = 'inventory:reservations:reserveStock';
const release = 'inventory:reservations:releaseStock';
const neverCalled = { text: 'inventory is never called', systems: [{ key: 'inventory:reservations', absent: true }] };
const unavailable = { text: 'inventory is unavailable', systems: [{ key: reserve }, { key: 'inventory:reservations' }] };
const canRelease = { text: 'inventory can release the stock', systems: [{ key: release }] };

describe('the operations a step reaches', () => {
  it('are all those of a system it names alone', () => {
    expect([stepReaches(neverCalled.systems, reserve), stepReaches(neverCalled.systems, release)]).toEqual([true, true]);
  });

  it('are only those it names, the system beside them being where it applies them', () => {
    expect([stepReaches(unavailable.systems, reserve), stepReaches(unavailable.systems, release)]).toEqual([true, false]);
  });
});

describe('what the APIs view says of an operation in a scenario', () => {
  const scenario = (name: string, ...gherkin: { text: string; systems: { key: string; absent?: boolean }[] }[]) => ({ name, gherkin });
  const awaiting = scenario('An order awaiting stock is cancelled', neverCalled);
  const down = scenario('Inventory is unavailable', unavailable);
  const cancelled = scenario('The customer cancels', canRelease);
  const released = { system: release, samples: ['{"orderId":"o-1"}'] };
  const callsOf = (subject: { name: string }) => (subject === cancelled ? [released] : []);

  it('shows the value the run captured', () => {
    expect(operationMocksOf(release, [cancelled], callsOf, () => 'played')).toEqual([{ scenario: cancelled, step: 'inventory can release the stock', value: released, evidence: 'captured' }]);
  });

  it('says an absence a phrase checks verified, never a value the run missed', () => {
    expect(operationMocksOf(release, [awaiting], callsOf, () => 'played').map((mock) => mock.evidence)).toEqual(['verifiedAbsent']);
  });

  it('leaves out a scenario whose phrase reaches another operation of the system', () => {
    expect(operationMocksOf(release, [down], callsOf, () => 'played')).toEqual([]);
  });

  it('says a call nobody saw and no phrase checks unobserved', () => {
    expect(operationMocksOf(release, [scenario('posed, not called', canRelease)], callsOf, () => 'played').map((mock) => mock.evidence)).toEqual(['unobserved']);
  });

  it('says of a scenario the run left out that this run did not play it, whatever its phrases', () => {
    expect(operationMocksOf(release, [awaiting, scenario('posed, not called', canRelease)], callsOf, () => 'leftOut').map((mock) => mock.evidence)).toEqual(['leftOut', 'leftOut']);
  });

  it('says of a scenario the run skipped that it was skipped, never that an absence is verified or that nothing checks the call', () => {
    expect(operationMocksOf(release, [awaiting, scenario('posed, not called', canRelease)], callsOf, () => 'skipped').map((mock) => mock.evidence)).toEqual(['skipped', 'skipped']);
  });

  it('keeps the value the run captured, whatever the end of its scenario', () => {
    expect(operationMocksOf(release, [cancelled], callsOf, () => 'skipped').map((mock) => mock.evidence)).toEqual(['captured']);
  });

  it('says not captured only when no run measured the scenario', () => {
    expect(operationMocksOf(release, [awaiting, cancelled], () => [], () => 'noRun').map((mock) => mock.evidence)).toEqual(['notCaptured', 'notCaptured']);
  });
});
