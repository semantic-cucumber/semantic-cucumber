import { describe, expect, it } from 'vitest';
import type { Observable } from '@semantic-cucumber/system';
import { ScenarioObservation } from '../../../src/runtime/observation/observation';
import { builtByLibrary } from '../../built-by-library';

function storageKey(name: string) {
  let kept = 'nothing';
  const system = builtByLibrary({
    name,
    form: 'state',
    readsPresent: true,
    mark: async () => kept,
    since: async () => kept,
    fingerprint: async () => kept,
  }) as Observable<unknown, unknown>;
  return { system, keep: (value: string) => (kept = value) };
}

async function watchedFromTheAct(...keys: Observable<unknown, unknown>[]): Promise<ScenarioObservation> {
  const observation = new ScenarioObservation();
  observation.watchForHoles([], keys);
  await observation.baselineSentinels();
  return observation;
}

describe('what the library writes in a watched state during the act', () => {
  // The actor's session goes into the browser at its first gesture, in the When: it is the scenario's setup, late.
  it('is no effect of the act, as the session of the actor put in the browser', async () => {
    const session = storageKey('storage:library.session');
    const observation = await watchedFromTheAct(session.system);

    await observation.excludeLibraryWrite(async () => {
      session.keep('token-of-alice');
    });
    await observation.snapshotSentinels();

    expect(await observation.holes()).toEqual([]);
  });

  it('leaves a hole what the application wrote there before', async () => {
    const session = storageKey('storage:library.session');
    const observation = await watchedFromTheAct(session.system);

    session.keep('token-the-app-wrote');
    await observation.excludeLibraryWrite(async () => {
      session.keep('token-of-alice');
    });
    await observation.snapshotSentinels();

    expect(await observation.holes()).toEqual([{ system: session.system, delta: 'token-of-alice' }]);
  });

  it('leaves a hole what the application writes there after', async () => {
    const session = storageKey('storage:library.session');
    const observation = await watchedFromTheAct(session.system);

    await observation.excludeLibraryWrite(async () => {
      session.keep('token-of-alice');
    });
    session.keep('token-refreshed');
    await observation.snapshotSentinels();

    expect(await observation.holes()).toEqual([{ system: session.system, delta: 'token-refreshed' }]);
  });
});
