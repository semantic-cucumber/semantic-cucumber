import { describe, expect, it } from 'vitest';
import { beforeEachScenarioFirstStep } from '../../../src/runtime/steps/first-step';

type Handler = (parameter: { readonly pickle?: { readonly id?: string }; readonly testCaseStartedId?: string }) => Promise<void>;

function registeredHook(task: (step: Parameters<Handler>[0]) => Promise<void>): { handler: Handler; timeout: number } {
  let registered: { handler: Handler; timeout: number } | undefined;
  beforeEachScenarioFirstStep((options, handler) => (registered = { handler, timeout: options.timeout }), 120_000, task);
  if (registered === undefined) throw new Error('no hook registered');
  return registered;
}

const stepOf = (scenario: string) => ({ pickle: { id: scenario } });

describe('beforeEachScenarioFirstStep', () => {
  it('runs its task once per scenario, however many steps follow', async () => {
    let runs = 0;
    const hook = registeredHook(async () => void runs++);

    await hook.handler(stepOf('a'));
    await hook.handler(stepOf('a'));
    await hook.handler(stepOf('a'));

    expect(runs).toBe(1);
  });

  // 139: a push connection lasts a scenario, so the next one opens its own.
  it('runs its task again at the first step of the next scenario', async () => {
    let runs = 0;
    const hook = registeredHook(async () => void runs++);

    await hook.handler(stepOf('a'));
    await hook.handler(stepOf('b'));
    await hook.handler(stepOf('b'));

    expect(runs).toBe(2);
  });

  // A retry keeps the pickle but starts a new attempt, whose After closed the last connection.
  it('runs its task again for a new attempt of the same scenario', async () => {
    let runs = 0;
    const hook = registeredHook(async () => void runs++);

    await hook.handler({ pickle: { id: 'a' }, testCaseStartedId: 'attempt-1' });
    await hook.handler({ pickle: { id: 'a' }, testCaseStartedId: 'attempt-1' });
    await hook.handler({ pickle: { id: 'a' }, testCaseStartedId: 'attempt-2' });

    expect(runs).toBe(2);
  });

  it('hands its task the step it runs before, to name the scenario', async () => {
    let seen: unknown;
    const hook = registeredHook(async (step) => void (seen = step));

    await hook.handler({ pickle: { id: 'a' }, testCaseStartedId: 'attempt-1' });

    expect(seen).toEqual({ pickle: { id: 'a' }, testCaseStartedId: 'attempt-1' });
  });

  // Cucumber gives a step hook 5 s by default: a Kafka consumer or a socket handshake can take longer.
  it('gives its hook the timeout it is asked for', () => {
    expect(registeredHook(async () => undefined).timeout).toBe(120_000);
  });

  it('fails every step of a scenario on the same cause when the task fails, and tries again in the next one', async () => {
    let runs = 0;
    const hook = registeredHook(async () => {
      runs++;
      throw new Error('socket refused');
    });

    await expect(hook.handler(stepOf('a'))).rejects.toThrow('socket refused');
    await expect(hook.handler(stepOf('a'))).rejects.toThrow('socket refused');
    expect(runs).toBe(1);
    await expect(hook.handler(stepOf('b'))).rejects.toThrow('socket refused');
    expect(runs).toBe(2);
  });
});
