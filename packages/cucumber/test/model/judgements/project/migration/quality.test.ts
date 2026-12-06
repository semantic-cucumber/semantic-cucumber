import { describe, expect, it } from 'vitest';
import { scenarioKey } from '../../../../../src/vocabulary/scenario-identity';
import type { ActorKind } from '../../../../../src/analysis/declarations/actor-kinds';
import type { ScenarioEntry } from '../../../../../src/model/facts/project/scenarios';
import { buildQuality, scenarioMigrationLevel } from '../../../../../src/model/judgements/project/migration/quality';

function scenario(over: Partial<ScenarioEntry>): ScenarioEntry {
  return {
    scenario: 'S',
    label: 'S',
    feature: 'f.feature',
    domain: 'd',
    line: 1,
    actors: [],
    actions: [],
    outcomes: [],
    inputs: [],
    effects: [],
    absences: [],
    semanticSteps: 0,
    steps: 0,
    gherkin: [],
    ...over,
    key: over.key ?? scenarioKey(over.feature ?? 'f.feature', over.line ?? 1, over.scenario ?? 'S'),
  };
}

const kinds: Record<string, ActorKind> = { customer: 'human' };
const back = { front: false };
const front = { front: true };

describe('scenarioMigrationLevel', () => {
  it('scores 0 a blank scenario: no actor, no action, no result', () => {
    expect(scenarioMigrationLevel(scenario({}), kinds, back)).toBe(0);
  });

  it('scores 5 a fully modelled scenario', () => {
    const full = scenario({
      actors: ['customer'],
      actions: ['Request an access'],
      outcomes: ['200'],
      steps: 4,
      semanticSteps: 4,
      effects: [{ system: 'customer-profiles', family: 'partner', label: 'grant' }],
    });
    expect(scenarioMigrationLevel(full, kinds, back)).toBe(5);
  });

  it('does not penalise a read-only scenario for having no effect (black box = bonus)', () => {
    // Actor + action + result + semantic steps, but no effect: 9/10 → 4.5.
    const readOnly = scenario({
      actors: ['customer'],
      actions: ['Read an order'],
      outcomes: ['200'],
      steps: 3,
      semanticSteps: 3,
    });
    expect(scenarioMigrationLevel(readOnly, kinds, back)).toBe(4.5);
  });

  // A use case of the screen answers no status: 3 for the use case, 2 for the actor, 2 for the steps, 1 for the black box.
  it('rates a scenario of a front on what it can have, without a result, out of 8 points', () => {
    const cancelling = scenario({
      actors: ['customer'],
      actions: ['Cancel an order'],
      steps: 4,
      semanticSteps: 4,
      inputs: [{ system: 'orders', family: 'partner', ops: ['cancelOrder'], failing: false }],
    });

    expect(scenarioMigrationLevel(cancelling, kinds, front)).toBe(5);
    // The same scenario of a back misses its result: 8/10.
    expect(scenarioMigrationLevel(cancelling, kinds, back)).toBe(4);
    // Half its steps semantic: (3 + 2 + 1 + 1)/8 × 5.
    expect(scenarioMigrationLevel({ ...cancelling, semanticSteps: 2 }, kinds, front)).toBeCloseTo(35 / 8);
  });

  it('rates every scenario of a front out of 8 points, one that captures a status included', () => {
    const calling = scenario({ actors: ['customer'], actions: ['Cancel an order'], outcomes: ['200'], steps: 2, semanticSteps: 2 });

    expect(scenarioMigrationLevel(calling, kinds, front)).toBeCloseTo(35 / 8);
  });

  it('still misses the use case of a scenario of a front that plays none: 5 points out of 8', () => {
    const visiting = scenario({ actors: ['customer'], steps: 3, semanticSteps: 3, inputs: [{ system: 'catalog', family: 'partner', ops: ['productBySku'], failing: false }] });

    expect(scenarioMigrationLevel(visiting, kinds, front)).toBeCloseTo(25 / 8);
  });

  it('rates a scenario an event triggers the same on a front as on a back', () => {
    const pushed = scenario({ actions: ['Show the customer the parcel left'], events: ['OrderShipped'], steps: 3, semanticSteps: 3 });

    expect(scenarioMigrationLevel(pushed, kinds, front)).toBeCloseTo(25 / 6);
    expect(scenarioMigrationLevel(pushed, kinds, back)).toBeCloseTo(25 / 6);
  });

  it('rates a scenario an event triggers on what it can have, without an actor nor a result (d10)', () => {
    const notified = scenario({
      actions: ['Notify the customer of a shipped order'],
      events: ['OrderShipped'],
      steps: 3,
      semanticSteps: 3,
      effects: [{ system: 'push:notifications', family: 'push', label: 'orderShipped' }],
    });
    expect(scenarioMigrationLevel(notified, kinds, back)).toBe(5);
    // Use case + semantic steps, no effect: (3 + 2 + 0)/6 × 5.
    expect(scenarioMigrationLevel({ ...notified, effects: [] }, kinds, back)).toBeCloseTo(25 / 6);
  });

  it('downgrades an action named by a raw HTTP verb', () => {
    const raw = scenario({ actors: ['customer'], actions: ['DELETE /v1/things'], outcomes: ['204'], steps: 2, semanticSteps: 2 });
    // Without a named action: (0 + 2 + 2 + 2 + 0)/10 × 5 = 3.
    expect(scenarioMigrationLevel(raw, kinds, back)).toBe(3);
  });
});

describe('buildQuality', () => {
  it('aggregates into an overall % and per domain, scores descending', () => {
    const quality = buildQuality(
      [
        scenario({ domain: 'orders', actors: ['customer'], actions: ['Place an order'], outcomes: ['201'], steps: 2, semanticSteps: 2, effects: [{ system: 's', family: 'partner', label: 'l' }] }),
        scenario({ domain: 'legacy' }),
      ],
      kinds,
      back,
    );

    expect(quality.percent).toBe(50); // (100 + 0) / 2
    expect(quality.withoutModel).toBe(1);
    expect(quality.byDomain.map((d) => d.domain)).toEqual(['orders', 'legacy']);
    expect(quality.byDomain[0]).toEqual({ domain: 'orders', percent: 100, scenarios: 1 });
  });

  it('gives a zero % and no domain without scenarios', () => {
    expect(buildQuality([], kinds, back)).toEqual({ percent: 0, scenarios: 0, withoutModel: 0, byDomain: [] });
  });
});
