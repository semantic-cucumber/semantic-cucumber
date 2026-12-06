import { describe, expect, it } from 'vitest';
import { StepObservation, type StepWatcher } from '../../../src/runtime/observation/observed-steps';
import type { Touch } from '../../../src/model/facts/run/observed-run';

const row = (table: string): Touch => ({ kind: 'row', database: 'default', table, change: 'created', after: { id: 1 } });

/** A watcher that hands out, at each step's end, what the test queued for it. */
function queued(...steps: Touch[][]): StepWatcher & { starts: number } {
  const watcher = {
    starts: 0,
    async start() {
      watcher.starts += 1;
    },
    async next() {
      return steps.shift() ?? [];
    },
  };
  return watcher;
}

describe('what each step of a scenario touched, with run --observe', () => {
  it('lists the steps in the order they were played, each with what every watcher saw during it', async () => {
    const observation = new StepObservation([queued([row('orders')], []), queued([], [row('checkouts')])]);

    await observation.beginScenario();
    await observation.endStep({ line: 4, text: 'the customer email is unconfirmed', phase: 'given', fromBackground: true });
    await observation.endStep({ line: 12, text: 'a customer calls POST /v1/checkout', phase: 'when', fromBackground: false });

    expect(observation.finish()).toEqual({
      steps: [
        { line: 4, text: 'the customer email is unconfirmed', phase: 'given', fromBackground: true, touched: [row('orders')] },
        { line: 12, text: 'a customer calls POST /v1/checkout', phase: 'when', fromBackground: false, touched: [row('checkouts')] },
      ],
    });
  });

  it('starts every watcher at the beginning of each scenario, and forgets the steps of the one before', async () => {
    const watcher = queued([row('orders')]);
    const observation = new StepObservation([watcher]);

    await observation.beginScenario();
    await observation.endStep({ line: 4, text: 'a', phase: 'given', fromBackground: false });
    await observation.beginScenario();

    expect(watcher.starts).toBe(2);
    expect(observation.finish()).toEqual({ steps: [] });
  });

  it('says what a watcher could not follow, and why, with the steps of each scenario', async () => {
    const blind: StepWatcher = { ...queued(), unwatched: () => ['bus events: publishes straight into a queue'] };
    const observation = new StepObservation([queued(), blind]);

    await observation.beginScenario();

    expect(observation.finish()).toEqual({ steps: [], unwatched: ['bus events: publishes straight into a queue'] });
  });

  it('keeps, for the end of the run, each reason once, whichever scenario met it', async () => {
    let reasons = ['bus default: not caught up'];
    const late: StepWatcher = { ...queued(), unwatched: () => reasons };
    const observation = new StepObservation([late]);

    await observation.beginScenario();
    observation.finish();
    reasons = [];
    await observation.beginScenario();
    observation.finish();

    expect(observation.unwatched()).toEqual(['bus default: not caught up']);
  });

  it('counts the time spent watching, for the notice at the end of the run', async () => {
    let now = 0;
    const slow: StepWatcher = {
      async start() {
        now += 30;
      },
      async next() {
        now += 5;
        return [];
      },
    };
    const observation = new StepObservation([slow], () => now);

    await observation.beginScenario();
    await observation.endStep({ line: 1, text: 'a', phase: 'given', fromBackground: false });
    await observation.endStep({ line: 2, text: 'b', phase: 'when', fromBackground: false });

    expect(observation.spentMs()).toBe(40);
  });
});

describe('the notice of what observing each step cost', () => {
  it('says the time spent, in seconds, at the end of a run with --observe', async () => {
    const { CATALOGS, createTranslator } = await import('../../../src/i18n');
    const { observationNotice } = await import('../../../src/runtime/observation/observed-steps');
    const en = createTranslator(CATALOGS.en, 'en');

    expect(observationNotice(3240, [], en)).toBe('Observing each step (--observe) took 3.2 s.');
  });

  it('says it in milliseconds under a second, where tenths of seconds would read as nothing', async () => {
    const { CATALOGS, createTranslator } = await import('../../../src/i18n');
    const { observationNotice } = await import('../../../src/runtime/observation/observed-steps');
    const en = createTranslator(CATALOGS.en, 'en');

    expect(observationNotice(42.4, [], en)).toBe('Observing each step (--observe) took 42 ms.');
  });

  it('names, under the time spent, each bus whose messages it could not read, with the reason', async () => {
    const { CATALOGS, createTranslator } = await import('../../../src/i18n');
    const { observationNotice } = await import('../../../src/runtime/observation/observed-steps');
    const en = createTranslator(CATALOGS.en, 'en');

    expect(observationNotice(42, ['bus events: publishes straight into a queue'], en)).toBe(
      'Observing each step (--observe) took 42 ms.\n  Not observed: bus events: publishes straight into a queue',
    );
  });
});
