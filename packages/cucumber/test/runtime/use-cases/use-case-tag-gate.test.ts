import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';
import { afterEach, describe, expect, it } from 'vitest';
import { Messages } from '../../../src/runtime/use-cases/event';
import { forgetUseCases, UseCases } from '../../../src/runtime/use-cases/use-case';
import { useCaseTagDependencies, type TaggedScenario } from '../../../src/runtime/use-cases/use-case-tag-gate';

afterEach(() => forgetUseCases());

/** What Cucumber hands a `Before` hook for the first scenario of the source. */
function scenarioOf(source: string): TaggedScenario {
  const gherkinDocument = new Parser(new AstBuilder(IdGenerator.incrementing()), new GherkinClassicTokenMatcher()).parse(source);
  const scenario = gherkinDocument.feature!.children.find((child) => child.scenario !== undefined)!.scenario!;
  return {
    gherkinDocument,
    pickle: { uri: 'features/shipping/cancelled-order.feature', name: scenario.name, astNodeIds: [scenario.id], location: scenario.location },
  };
}

function enteredGate(source: string) {
  const hooks: ((parameter: TaggedScenario) => void)[] = [];
  const dependencies = useCaseTagDependencies((handler) => void hooks.push(handler));
  dependencies.install();
  for (const hook of hooks) hook(scenarioOf(source));
  return dependencies.gate;
}

const orderCancelled = () => Messages.create<{ orderId: string }>({ topic: 'orders', name: 'OrderCancelled' });

describe('a scenario of an event names at most one use case before its event is delivered', () => {
  it('lets the event go when the scenario or its feature names one', () => {
    const gate = enteredGate(`@use-case:stopShipment
Feature: Stop the shipment
  Scenario: Before the hand-over
    When orders announces that the order "o-1" is cancelled
`);

    expect(() => gate.refuseTwoUseCases()).not.toThrow();
  });

  it('lets the event go when the scenario names none: it counts outside the use cases, it is not refused', () => {
    const event = orderCancelled();
    UseCases.create({ description: 'Stop the shipment of a cancelled order', message: event });
    const gate = enteredGate(`Feature: Stop the shipment

  Scenario: Before the hand-over
    When orders announces that the order "o-1" is cancelled
`);

    expect(() => gate.refuseTwoUseCases()).not.toThrow();
  });

  it('refuses a scenario that names two use cases at one level', () => {
    const gate = enteredGate(`Feature: Stop the shipment
  @use-case:stopShipment @use-case:refundCarrierFees
  Scenario: Before the hand-over
    When orders announces that the order "o-1" is cancelled
`);

    expect(() => gate.refuseTwoUseCases()).toThrow(
      'The scenario "Before the hand-over" (features/shipping/cancelled-order.feature:3) names two use cases at one level ' +
        '(@use-case:refundCarrierFees, @use-case:stopShipment): a scenario tests one use case. Keep one, or write a scenario per use case.',
    );
  });

  it('installs its hook once, however many steps ask for it', () => {
    const hooks: unknown[] = [];
    const dependencies = useCaseTagDependencies((handler) => void hooks.push(handler));

    dependencies.install();
    dependencies.install();

    expect(hooks).toHaveLength(1);
  });
});
