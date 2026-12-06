import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator, type GherkinDocument, type Scenario } from '@cucumber/messages';
import { describe, expect, it } from 'vitest';
import { useCaseTagOf, type UseCaseTagReading } from '../../src/vocabulary/use-case-tag';

function parsed(source: string): GherkinDocument {
  return new Parser(new AstBuilder(IdGenerator.incrementing()), new GherkinClassicTokenMatcher()).parse(source);
}

function scenariosOf(document: GherkinDocument): Scenario[] {
  return (document.feature?.children ?? []).flatMap((child) => [
    ...(child.scenario === undefined ? [] : [child.scenario]),
    ...(child.rule?.children ?? []).flatMap((ruleChild) => (ruleChild.scenario === undefined ? [] : [ruleChild.scenario])),
  ]);
}

/** The reading of each scenario, or of each Examples row of an outline, in the order of the file. */
function readingsOf(source: string): UseCaseTagReading[] {
  const document = parsed(source);
  return scenariosOf(document).flatMap((scenario) => {
    const rows = scenario.examples.flatMap((examples) => examples.tableBody.map((row) => row.id));
    return rows.length === 0 ? [useCaseTagOf(document, [scenario.id])] : rows.map((row) => useCaseTagOf(document, [scenario.id, row]));
  });
}

describe('the use case a scenario of an event tests, told by its tag', () => {
  it('is none when no tag names one', () => {
    expect(readingsOf(`@slow
Feature: Shipping
  Scenario: Stop
    When an order is cancelled
`)).toEqual([{ kind: 'none' }]);
  });

  it('is the one its feature names, for every scenario of the feature', () => {
    expect(readingsOf(`@use-case:stopShipment
Feature: Shipping
  Scenario: Before the hand-over
    When an order is cancelled
  Scenario: After the hand-over
    When an order is cancelled
`)).toEqual([
      { kind: 'named', name: 'stopShipment', line: 1 },
      { kind: 'named', name: 'stopShipment', line: 1 },
    ]);
  });

  it('is the one its scenario names, which replaces the feature’s', () => {
    expect(readingsOf(`@use-case:mailParcelLeft
Feature: Parcel left
  Scenario: By mail
    When a parcel leaves
  @use-case:tellParcelLeft
  Scenario: Live
    When a parcel leaves
`)).toEqual([
      { kind: 'named', name: 'mailParcelLeft', line: 1 },
      { kind: 'named', name: 'tellParcelLeft', line: 5 },
    ]);
  });

  it('is the one its rule names, between the feature and the scenario', () => {
    expect(readingsOf(`@use-case:mailParcelLeft
Feature: Parcel left
  @use-case:tellParcelLeft
  Rule: Live
    Scenario: Live
      When a parcel leaves
`)).toEqual([{ kind: 'named', name: 'tellParcelLeft', line: 3 }]);
  });

  it('is the one an Examples block names, for its rows only', () => {
    expect(readingsOf(`@use-case:mailParcelLeft
Feature: Parcel left
  Scenario Outline: A parcel leaves for <city>
    When a parcel leaves for <city>

    Examples:
      | city  |
      | Paris |

    @use-case:tellParcelLeft
    Examples:
      | city |
      | Lyon |
`)).toEqual([
      { kind: 'named', name: 'mailParcelLeft', line: 1 },
      { kind: 'named', name: 'tellParcelLeft', line: 10 },
    ]);
  });

  it('is in conflict when one level names two, the same name twice counting once', () => {
    expect(readingsOf(`Feature: Parcel left
  @use-case:mailParcelLeft @use-case:tellParcelLeft
  Scenario: Both
    When a parcel leaves
  @use-case:mailParcelLeft @use-case:mailParcelLeft
  Scenario: Once
    When a parcel leaves
`)).toEqual([
      { kind: 'conflict', names: ['mailParcelLeft', 'tellParcelLeft'], line: 2 },
      { kind: 'named', name: 'mailParcelLeft', line: 5 },
    ]);
  });

  it('keeps the qualified name a tag gives when the use case is in two domains', () => {
    expect(readingsOf(`@use-case:notification.tellParcelLeft
Feature: Parcel left
  Scenario: Live
    When a parcel leaves
`)).toEqual([{ kind: 'named', name: 'notification.tellParcelLeft', line: 1 }]);
  });

  it('is none for a scenario the document does not hold', () => {
    expect(useCaseTagOf(parsed('@use-case:a\nFeature: F\n  Scenario: S\n    When x\n'), ['elsewhere'])).toEqual({ kind: 'none' });
  });
});
