import { describe, expect, it } from 'vitest';
import type { ScenarioRun } from '../../../../src/model/facts/run/execution';
import { persistedRunOf, runRead } from '../../../../src/model/facts/run/persisted-run';

const PLAYED = { feature: 'features/orders.feature', scenario: 'Cancel an order', line: 3, status: 'passed', durationMs: 12 } as const;

const seen = (...samples: string[]): ScenarioRun => ({ ...PLAYED, observedEffects: [{ system: 'db:orders', change: { kind: 'entries', count: 1 }, samples }] });
const samplesOf = (run: ScenarioRun): unknown => persistedRunOf(run).observedEffects?.[0]?.samples;
const throughAFile = (run: ScenarioRun): ScenarioRun => runRead(JSON.parse(JSON.stringify(persistedRunOf(run))));

describe('a scenario as its file holds it', () => {
  it('says what the run played, when it ended in ISO, and the messages as values', () => {
    const run: ScenarioRun = {
      ...PLAYED,
      stack: 'postgres + rabbit',
      filter: { tags: '@narrow', declared: 40 },
      suitePlayed: 'narrowerStack',
      startedAt: Date.UTC(2026, 11, 21, 6, 29),
      endedAt: Date.UTC(2026, 11, 21, 6, 30),
      receivedEvents: [{ id: 'OrderPlaced', samples: ['{"data":{"id":"o-1"}}'], contents: ['{"id":"o-1"}'] }],
      sentMessages: [{ id: 'OrderPlaced', channel: 'bus', payload: '["o-1"]' } as never],
      requests: [{ method: 'POST', path: '/orders', request: '{"items":[]}', response: 'Created' }],
    };

    expect(persistedRunOf(run)).toEqual({
      ...PLAYED,
      played: { stack: 'postgres + rabbit', tags: '@narrow', declared: 40, suite: 'narrowerStack' },
      startedAt: '2026-12-21T06:29:00.000Z',
      endedAt: '2026-12-21T06:30:00.000Z',
      receivedEvents: [{ id: 'OrderPlaced', samples: [{ data: { id: 'o-1' } }], contents: [{ id: 'o-1' }] }],
      sentMessages: [{ id: 'OrderPlaced', channel: 'bus', payload: ['o-1'] }],
      requests: [{ method: 'POST', path: '/orders', request: { items: [] }, response: 'Created' }],
    });
    expect(throughAFile(run)).toEqual(run);
  });

  it.each(['silentEffects', 'otherReactions', 'effectsWhileNotMigrated', 'observedEffects', 'screenReads', 'seededStates', 'consumedQueries', 'staticCalls', 'unmockedQueries'])('keeps the samples of %s as values', (field) => {
    const run = { ...PLAYED, [field]: [{ samples: ['{"id":"o-1"}'] }] } as unknown as ScenarioRun;

    expect(persistedRunOf(run)).toMatchObject({ [field]: [{ samples: [{ id: 'o-1' }] }] });
  });

  it('gives back the hooks that failed and the systems it could not see', () => {
    const run: ScenarioRun = { ...PLAYED, failedHooks: [{ kind: 'after', message: 'closed' }], unobserved: [{ reason: 'busLate', system: 'default', waitedMs: 500 }] };

    expect(throughAFile(run)).toEqual(run);
  });

  it('says nothing of what the run did not tell', () => {
    expect(persistedRunOf(PLAYED)).toEqual(PLAYED);
    expect(runRead(PLAYED)).toEqual(PLAYED);
  });

  // Written back as a value, each of these would read otherwise than what the service sent.
  it.each([['a number past what is counted exactly', '{"id":12345678901234567890}'], ['spaces', '[1, 2]'], ['a text cut to its bound', '{"id":"o-1…'], ['a text between quotes', '"abc"'], ['a plain text', 'o-1']])('keeps as a text a sample with %s', (_kind, sample) => {
    expect(samplesOf(seen(sample))).toEqual([sample]);
    expect(throughAFile(seen(sample))).toEqual(seen(sample));
  });

  it('names a mock by its rank, which the next run gives it too, and keeps the call it served', () => {
    const observed = (mock: string, other: string): ScenarioRun =>
      ({
        ...PLAYED,
        observed: {
          steps: [
            { line: 4, text: 'a mock', phase: 'given', fromBackground: false, touched: [{ kind: 'mock', change: 'posted', id: other, method: 'GET', response: { status: 200 } }, { kind: 'mock', change: 'posted', id: mock, method: 'GET', response: { status: 200 } }] },
            { line: 5, text: 'a call', phase: 'when', fromBackground: false, touched: [{ kind: 'call', method: 'GET', servedBy: { id: mock, name: 'the product' } }] },
          ],
        },
      }) as unknown as ScenarioRun;

    const written = persistedRunOf(observed('7f1c', 'a90b'));

    expect(written.observed?.steps.flatMap(({ touched }) => touched.map((touch) => (touch.kind === 'mock' ? touch.id : touch.kind === 'call' ? touch.servedBy?.id : undefined)))).toEqual(['1', '2', '2']);
    expect(written).toEqual(persistedRunOf(observed('c33d', '01fe')));
  });
});
