import { describe, expect, it } from 'vitest';
import { frontScenarioEffectsOf } from '../../../../../../src/report/pages/run-report/front/scenarios/front-scenario-effects';

const cartWritten = { system: 'storage:shop.cart', change: { kind: 'entries', count: 1 } as const, samples: ['{"sku":"desk-lamp"}'] };
const viewed = { system: 'storage:tab.recentlyViewed', change: { kind: 'entries', count: 1 } as const, samples: ['{"sku":"desk-lamp"}'] };
const toast = { system: 'dom:layout::toasts', change: { kind: 'entries', count: 1 } as const, samples: ['{"text":"Added"}'] };

describe('the effects a front scenario left that no phrase checked', () => {
  it('shows nothing for a scenario that left none', () => {
    expect(frontScenarioEffectsOf({})).toBeNull();
  });

  it('names each hole with what changed, and opens what it holds', () => {
    expect(frontScenarioEffectsOf({ status: 'passed', silentEffects: [cartWritten] })).toEqual({
      unchecked: {
        label: { key: 'front.scenario.unchecked' },
        lines: [{ system: 'storage:shop.cart', change: { key: 'effect.entries', params: { count: 1 } }, payloads: [cartWritten] }],
      },
      observed: null,
      others: null,
    });
  });

  it('lists as only observed what a scenario that did not pass left: it stopped before the phrase that would have checked it', () => {
    expect(frontScenarioEffectsOf({ status: 'failed', silentEffects: [cartWritten] })).toEqual({
      unchecked: null,
      observed: {
        label: { key: 'front.scenario.observed' },
        lines: [{ system: 'storage:shop.cart', change: { key: 'effect.entries', params: { count: 1 } }, payloads: [cartWritten] }],
      },
      others: null,
    });
  });

  // Several gestures say nothing about which one wrote: their effects are listed apart, folded, never as holes.
  it('lists apart, counted, the effects no gesture in particular owns', () => {
    expect(frontScenarioEffectsOf({ otherReactions: [viewed, toast] })).toEqual({
      unchecked: null,
      observed: null,
      others: {
        label: { key: 'front.scenario.otherEffects', params: { count: 2 } },
        lines: [
          { system: 'storage:tab.recentlyViewed', change: { key: 'effect.entries', params: { count: 1 } }, payloads: [viewed] },
          { system: 'dom:layout::toasts', change: { key: 'effect.entries', params: { count: 1 } }, payloads: [toast] },
        ],
      },
    });
  });

  it('shows the holes and the other effects side by side when a scenario left both', () => {
    const shown = frontScenarioEffectsOf({ status: 'passed', silentEffects: [cartWritten], otherReactions: [viewed] });

    expect(shown?.unchecked?.lines.map((line) => line.system)).toEqual(['storage:shop.cart']);
    expect(shown?.others?.lines.map((line) => line.system)).toEqual(['storage:tab.recentlyViewed']);
  });

  it('says under a hole the Then that only read it as it stands, and the verb that checks the write', () => {
    const kept = { system: 'storage:shop.cart', systemKey: 'storage:shop.cart', change: { kind: 'keptNow', count: 1 } as const, samples: [] };
    const steps = [{ text: 'the browser keeps the lamp', role: 'outcome', line: 6, systems: [{ key: 'storage:shop', mentioned: true, reads: 'storage:shop.cart' }] }];

    expect(frontScenarioEffectsOf({ status: 'passed', silentEffects: [kept] }, steps)?.unchecked?.lines[0]?.advice).toEqual({
      key: 'front.scenario.readAsState',
      params: { step: 'the browser keeps the lamp', verb: 'changedIn' },
    });
  });

  it('says nothing more under a hole no Then read', () => {
    expect(frontScenarioEffectsOf({ status: 'passed', silentEffects: [cartWritten] }, [])?.unchecked?.lines[0]).not.toHaveProperty('advice');
  });
});
