import { afterEach, describe, expect, it } from 'vitest';
import { unobservedLog } from '../../../src/runtime/observation/closing/unobserved-log';
import { openScenarioChannels } from '../../../src/runtime/systems/scenario-channels';

const push = (family: string) => family === 'push';
const scenario = { pickle: { name: 'The identity service is down', uri: 'features/live.feature', location: { line: 4 } } };

afterEach(() => unobservedLog.reset());

describe('the push channels of a scenario', () => {
  it('open, and a refusal is kept with the scenario and the view that reads the channel', async () => {
    const opened: string[] = [];
    const refusals = [{ system: 'ws:live', cause: 'refused (401)' }];

    await openScenarioChannels({ watchAll: async () => void opened.push('push'), refusalsOf: () => refusals }, push, scenario);

    expect(opened).toEqual(['push']);
    expect(unobservedLog.snapshot()).toEqual([{ feature: 'features/live.feature', scenario: 'The identity service is down', line: 4, unobserved: [{ reason: 'channelRefused', system: 'ws:live', cause: 'refused (401)' }] }]);
  });

  it('leave nothing to say when they all opened', async () => {
    await openScenarioChannels({ watchAll: async () => undefined, refusalsOf: () => [] }, push, scenario);

    expect(unobservedLog.snapshot()).toEqual([]);
  });

  it('keep no secret of the address a client says it tried: the console prints the refusal as it is kept', async () => {
    await openScenarioChannels({ watchAll: async () => undefined, refusalsOf: () => [{ system: 'ws:live', cause: 'ws://live.example/feed?api_key=k-123 refused the connection' }] }, push, scenario);

    expect(unobservedLog.snapshot()[0]!.unobserved[0]!.cause).toBe('ws://live.example/feed?api_key=<redacted> refused the connection');
  });

  it('are said once by view, whatever the times a scenario is told of it', () => {
    const identity = { feature: 'features/live.feature', scenario: 'The identity service is down', line: 4 };
    const late = (system: string) => ({ reason: 'viewBuiltLate' as const, system });

    unobservedLog.record(identity, [late('ws:late'), late('ws:late'), late('ws:other')]);
    unobservedLog.record(identity, [late('ws:late')]);

    expect(unobservedLog.snapshot()[0]!.unobserved).toEqual([late('ws:late'), late('ws:other')]);
  });
});
