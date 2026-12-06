import { describe, expect, it } from 'vitest';
import { createExplorerStore } from '../../../../../../../src/report/pages/run-report/back/explorer/store/explorer-store';
import { explorerStateOf, withScenarioChosen, withView } from '../../../../../../../src/report/pages/run-report/back/explorer/store/explorer-state';

const start = () => explorerStateOf<never>({ kind: 'rich' }, 'box');

describe('the store of the explorer', () => {
  it('holds the state it starts with', () => {
    const initial = start();

    expect(createExplorerStore(initial).state()).toBe(initial);
  });

  it('changes by a transition and tells every part that follows it', () => {
    const store = createExplorerStore(start());
    const told: number[][] = [[], []];
    store.subscribe((state) => told[0]!.push(state.chosen));
    store.subscribe((state) => told[1]!.push(state.chosen));

    store.change((state) => withScenarioChosen(state, 2));

    expect([store.state().chosen, told]).toEqual([2, [[2], [2]]]);
  });

  it('tells nobody when a transition leaves the state as it was', () => {
    const store = createExplorerStore(start());
    const told: unknown[] = [];
    store.subscribe((state) => told.push(state));

    store.change((state) => state);

    expect(told).toEqual([]);
  });

  it('no longer tells a part that stopped following it', () => {
    const store = createExplorerStore(start());
    const told: string[] = [];
    const stop = store.subscribe((state) => told.push(state.viewMode));

    store.change((state) => withView(state, 'sequence'));
    stop();
    store.change((state) => withView(state, 'replay'));

    expect(told).toEqual(['sequence']);
  });
});
