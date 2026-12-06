import { describe, expect, it } from 'vitest';
import { CLOSED_TREE } from '../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/tree/tree-state';
import { frontTreeOf } from '../../../../../../src/report/pages/run-report/front/scenarios/front-tree';
import { inEnglish } from '../../back/home/in-english';
import { benchModelOf, frozenFactsNamed } from '../../../../invariants/bench-models';

// The bench in its current facts: a model frozen before the front's rule judged its gestures otherwise.
const storefront = benchModelOf('demo-shop-storefront', frozenFactsNamed('demo-shop-storefront.model.json')).model;
const say = inEnglish as (text: unknown) => string;
const LEFT = 'orders/tracking.feature:43';

describe('the tree of the scenarios of a front', () => {
  it('holds the scenarios of several acts too, set apart from the measure but never hidden', () => {
    const first = storefront.scenarios[0]!;
    const twoActs = { ...first, key: 'cart/photos.feature:29|Adds then goes to see', scenario: 'Adds then goes to see', label: 'Adds then goes to see', playedActs: ['adds a lamp', 'opens the cart'] };
    const tree = frontTreeOf({ ...storefront, scenarios: [...storefront.scenarios, twoActs], scenariosOfSeveralActs: [twoActs] } as never);

    expect(tree.keys).toContain('cart/photos.feature:29|Adds then goes to see');
  });

  it('sets the scenarios of several acts in a group of their own, counted under no use case', () => {
    const first = storefront.scenarios[0]!;
    const twoActs = { ...first, key: 'cart/photos.feature:29|Adds then goes to see', scenario: 'Adds then goes to see', label: 'Adds then goes to see', domain: 'catalog', playedActs: ['adds a lamp', 'opens the cart'] };
    const incompleteness = { ...storefront.incompleteness!, scenarios: [...storefront.incompleteness!.scenarios, { key: twoActs.key, problems: [{ kind: 'severalActs', line: 33 }] }] };
    const tree = frontTreeOf({ ...storefront, scenarios: [...storefront.scenarios, twoActs], scenariosOfSeveralActs: [twoActs], incompleteness } as never);
    expect(tree.openedOn(CLOSED_TREE, twoActs.key).open).toEqual(['d|catalog', 'g|catalog|severalActs']);
  });

  it('opens on the first scenario of the front, unfolded down to it alone', () => {
    const tree = frontTreeOf(storefront);

    expect(tree.opening()).toEqual({ ...CLOSED_TREE, current: tree.keys[0], open: ['d|access', 'g|access|gesturesOnly'] });
  });

  describe('when the first scenarios recorded no replay', () => {
    const execution = storefront.execution as unknown as { readonly byScenario: Record<string, Record<string, unknown> | undefined> };
    const withoutReplay = (kept: (key: string) => boolean) => {
      const byScenario = Object.fromEntries(
        Object.entries(execution.byScenario).map(([key, run]) => {
          if (run === undefined || kept(key)) return [key, run];
          const { replay: _dropped, ...rest } = run;
          return [key, rest];
        }),
      );
      return frontTreeOf({ ...storefront, execution: { ...execution, byScenario } } as never);
    };
    const keys = frontTreeOf(storefront).keys;
    const afterTheFirstTwo = (key: string) => keys.indexOf(key) >= 2;

    it('opens on the first scenario that has a replay to show', () => {
      expect(withoutReplay(afterTheFirstTwo).opening().current).toBe(keys[2]);
    });

    it('opens on the first scenario when none recorded a replay', () => {
      expect(withoutReplay(() => false).opening().current).toBe(keys[0]);
    });

    it('opens a scenario asked for even without a replay', () => {
      expect(withoutReplay(afterTheFirstTwo).openedOn(CLOSED_TREE, keys[0]).current).toBe(keys[0]);
    });

    it('opens for a scenario it does not hold the one it opens on by default', () => {
      expect(withoutReplay(afterTheFirstTwo).openedOn(CLOSED_TREE, 'nowhere.feature:1|Gone').current).toBe(keys[2]);
    });
  });

  it('groups the scenarios of a front under the use cases the front declares, those of gestures only last', () => {
    const tree = frontTreeOf(storefront);
    const orders = tree.screenOf({ ...CLOSED_TREE, open: ['d|orders'] }, say).domains.find((domain) => domain.node === 'd|orders')!;

    const labels = orders.useCases!.map((useCase) => useCase.label);

    expect(labels.slice(0, -1).every((label) => typeof label === 'string')).toBe(true);
    expect(labels).toContain('Show the customer the parcel left');
    expect(labels.at(-1)).toEqual({ key: 'tree.gesturesOnly' });
  });

  it('opens a scenario asked for with every filter cleared, down to its use case, and the first one for a scenario it does not hold', () => {
    const tree = frontTreeOf(storefront);
    const left = tree.keys.find((key) => key.startsWith(LEFT))!;
    const filtered = { ...CLOSED_TREE, text: 'zzz', actor: 'visitor', status: 'failed' };

    expect([tree.openedOn(filtered, left), tree.openedOn(filtered, 'nowhere.feature:1|Gone').current]).toEqual([
      { ...CLOSED_TREE, current: left, open: ['d|orders', 'u|orders|Show the customer the parcel left'] },
      tree.keys[0],
    ]);
  });

  it('marks the scenario picked in it, keeping what the reader opened', () => {
    const tree = frontTreeOf(storefront);
    const left = tree.keys.find((key) => key.startsWith(LEFT))!;

    expect(tree.pickedIn({ ...CLOSED_TREE, open: ['d|cart'], current: tree.keys[0]! }, left)).toEqual({ ...CLOSED_TREE, open: ['d|cart'], current: left });
  });
});
