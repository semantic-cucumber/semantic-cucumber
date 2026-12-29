import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { teardownOnStrayFailure } from '../../../../src/entry-points/cli/environment/stray-failure';
import type { ExitCode } from '../../../../src/entry-points/cli/exit-code';

describe('a failure outside every step of a run', () => {
  const strayFailure = new Error('the pool lost its server');
  const watched = (known: ExitCode | undefined) => {
    const host = new EventEmitter();
    const said: unknown[] = [];
    const steps: string[] = [];
    const exited: number[] = [];
    const stop = teardownOnStrayFailure({ teardown: async () => void steps.push('teardown'), known: () => known, say: (error) => said.push(error), exit: (code) => exited.push(code), host });
    return { host, said, steps, exited, stop };
  };

  it('tears the environment down and exits with 1 while the run has no result', async () => {
    const { host, said, steps, exited } = watched(undefined);

    host.emit('uncaughtException', strayFailure);
    host.emit('uncaughtException', strayFailure);
    await new Promise((resolve) => setImmediate(resolve));

    expect({ said, steps, exited }).toEqual({ said: [strayFailure], steps: ['teardown'], exited: [1] });
  });

  it('is said once, however many follow, and changes nothing once the run has its result', () => {
    const { host, said, steps, exited } = watched(0);

    host.emit('uncaughtException', strayFailure);
    host.emit('uncaughtException', new Error('the console cannot be written'));

    expect({ said, steps, exited }).toEqual({ said: [strayFailure], steps: [], exited: [] });
  });

  it('is left to Cucumber while a step plays: it listens then, and blames the step', () => {
    const { host, said } = watched(undefined);
    host.on('uncaughtException', () => undefined);

    host.emit('uncaughtException', strayFailure);

    expect(said).toEqual([]);
  });

  it('is no longer watched once the run is over', () => {
    const { host, stop } = watched(0);

    stop();

    expect(host.listenerCount('uncaughtException')).toBe(0);
  });
});
