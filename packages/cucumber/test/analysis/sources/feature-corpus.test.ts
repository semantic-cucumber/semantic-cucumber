import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findFeatureFiles, readFeature } from '../../../src/analysis/sources/feature-corpus';

let root: string;

function readFeatureSource(source: string) {
  const file = path.join(root, 'order.feature');
  fs.writeFileSync(file, source);
  return readFeature(file, root);
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-feat-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('readFeature — a scenario’s identity', () => {
  it('gives two homonymous scenarios of two rules of one file two distinct keys', () => {
    const steps = readFeatureSource(`Feature: Notifications

  Rule: Created
    Scenario: The source is followed
      Given a source

  Rule: Removed
    Scenario: The source is followed
      Given a source
`);

    expect(steps.map((step) => step.key)).toEqual([
      'order.feature:4|The source is followed',
      'order.feature:8|The source is followed',
    ]);
  });

  // Cucumber names every row of such an outline by its title alone: only the row's line tells them apart.
  it('gives an outline without placeholder in its title one key per Examples row, under its raw title', () => {
    const steps = readFeatureSource(`Feature: Order

  Scenario Outline: Read an order
    When the user reads <order>

    Examples:
      | order |
      | A     |
      | B     |
`);

    expect(steps.map((step) => step.key)).toEqual(['order.feature:8|Read an order', 'order.feature:9|Read an order']);
    expect(steps.map((step) => step.scenarioLine)).toEqual([3, 3]);
  });
});

describe('readFeature', () => {
  it('returns the role of each keyword', () => {
    const steps = readFeatureSource(`Feature: Order

  Scenario: Delete
    Given an order exists
    When the user deletes it
    Then it is gone
`);

    expect(steps.map((s) => s.role)).toEqual(['context', 'action', 'outcome']);
  });

  it('returns the role of each keyword of a feature written in another language, its conjunctions and its star included', () => {
    const steps = readFeatureSource(`# language: fr
Fonctionnalité: Commandes

  Scénario: Une commande est passée
    Soit a customer
    Et a catalog
    Quand the customer places an order
    Alors the order is recorded
    Mais no mail is sent
    * the stock is reserved
`);

    expect(steps.map((s) => [s.keyword, s.role])).toEqual([
      ['Soit', 'context'],
      ['Et', 'context'],
      ['Quand', 'action'],
      ['Alors', 'outcome'],
      ['Mais', 'outcome'],
      ['*', 'outcome'],
    ]);
  });

  // The reader understands And/But by the keyword before them, so that is the role to check against the declaration.
  it('makes And and But inherit the previous keyword', () => {
    const steps = readFeatureSource(`Feature: Order

  Scenario: Delete
    Given an order exists
    And the order is empty
    When the user deletes it
    Then it is gone
    But no mail is sent
`);

    expect(steps.map((s) => s.role)).toEqual([
      'context',
      'context',
      'action',
      'outcome',
      'outcome',
    ]);
  });

  it('returns the file, the scenario and the line', () => {
    const [step] = readFeatureSource(`Feature: Order

  Scenario: Delete an order
    Given an order exists
`);

    expect(step).toMatchObject({
      text: 'an order exists',
      feature: 'order.feature',
      scenario: 'Delete an order',
      line: 4,
    });
  });

  // Isolating Background steps detached the state they set from the scenario using it, which the branches view needs.
  it('attaches the Background to each scenario', () => {
    const steps = readFeatureSource(`Feature: Order

  Background:
    Given an order exists

  Scenario: Delete
    When the user deletes it

  Scenario: Rename
    When the user renames it
`);

    expect(steps.map((s) => `${s.scenario} · ${s.text}`)).toEqual([
      'Delete · an order exists',
      'Delete · the user deletes it',
      'Rename · an order exists',
      'Rename · the user renames it',
    ]);
  });

  it('says the Rule a scenario is written under and the Examples row it plays, and nothing of either elsewhere', () => {
    const steps = readFeatureSource(`Feature: Orders

  Scenario: Outside any rule
    Given an order

  Rule: A paid order is kept
    Scenario Outline: Paid by <means>
      Given an order paid by <means>

      Examples:
        | means |
        | card  |
        | cash  |
`);

    expect(steps.map(({ scenario, rule, exampleLine }) => ({ scenario, rule, exampleLine }))).toEqual([
      { scenario: 'Outside any rule', rule: undefined, exampleLine: undefined },
      { scenario: 'Paid by card', rule: 'A paid order is kept', exampleLine: 12 },
      { scenario: 'Paid by cash', rule: 'A paid order is kept', exampleLine: 13 },
    ]);
  });

  // The run executes scenarios under a Rule: not descending into it made an all-Rule corpus look nearly empty.
  it('descends into the scenarios of a Rule', () => {
    const steps = readFeatureSource(`Feature: Notifications

  Rule: a notification is raised
    Scenario: nominal
      When an event is received
      Then a notification is created

  Rule: a notification is cleared
    Scenario: cleanup
      When the product is removed
      Then the notification is gone
`);

    expect(steps.map((s) => `${s.scenario} · ${s.text}`)).toEqual([
      'nominal · an event is received',
      'nominal · a notification is created',
      'cleanup · the product is removed',
      'cleanup · the notification is gone',
    ]);
  });

  it('attaches both the feature’s and the Rule’s Background to the Rule’s scenarios', () => {
    const steps = readFeatureSource(`Feature: Notifications

  Background:
    Given the service runs

  Rule: a notification is raised
    Background:
      Given an order exists

    Scenario: nominal
      When an event is received
`);

    expect(steps.map((s) => `${s.scenario} · ${s.text}`)).toEqual([
      'nominal · the service runs',
      'nominal · an order exists',
      'nominal · an event is received',
    ]);
  });

  // Read as is, an outline put « GET <endpoint> » in the model instead of the real routes.
  it('substitutes the Examples, one scenario per row', () => {
    const steps = readFeatureSource(`Feature: API

  Scenario Outline: Lecture (<api>)
    When a customer calls GET <endpoint>
    Then the response status is 200

    Examples:
      | api | endpoint   |
      | v1  | /v1/orders |
      | v2  | /v2/orders |
`);

    expect(steps.map((s) => `${s.scenario} · ${s.text}`)).toEqual([
      'Lecture (v1) · a customer calls GET /v1/orders',
      'Lecture (v1) · the response status is 200',
      'Lecture (v2) · a customer calls GET /v2/orders',
      'Lecture (v2) · the response status is 200',
    ]);
  });

  // The run names a case by its pickle: the title with the example values substituted. Any other
  // name and the case never meets its run — no status, no journey, no measured acts.
  it('names a case as the run names it, title substituted', () => {
    const steps = readFeatureSource(`Feature: Accès

  Scenario Outline: un visiteur demande <page>
    When a visitor asks for "<address>"

    Examples:
      | page    | address  |
      | l'admin | /admin   |
`);

    expect(steps[0]?.scenario).toBe("un visiteur demande l'admin");
  });

  it('tells apart by their values the cases of a title without placeholder', () => {
    const steps = readFeatureSource(`Feature: Accès

  Scenario Outline: refus
    When a visitor asks for "<address>"

    Examples:
      | address |
      | /admin  |
      | /tasks  |
`);

    expect(steps.map((s) => s.scenario)).toEqual(['refus [/admin]', 'refus [/tasks]']);
  });

  it('leaves a placeholder without a column untouched', () => {
    const steps = readFeatureSource(`Feature: API

  Scenario Outline: X
    When a customer calls GET <inconnu>

    Examples:
      | api |
      | v1  |
`);

    expect(steps[0]?.text).toBe('a customer calls GET <inconnu>');
  });

  // A line-by-line reading would take doc string content that looks like a step for one.
  it('does not take doc string content for steps', () => {
    const steps = readFeatureSource(`Feature: Order

  Scenario: Payload
    When the user posts
      """
      Given this is not a step
      Then neither is this
      """
    Then it is accepted
`);

    expect(steps.map((s) => s.text)).toEqual(['the user posts', 'it is accepted']);
  });

  it('ignores comments and tags', () => {
    const steps = readFeatureSource(`# un commentaire
@lent @api
Feature: Order

  @ignore
  Scenario: Delete
    Given an order exists
`);

    expect(steps).toHaveLength(1);
  });
});

describe('readFeature — the use case a scenario of an event tests', () => {
  it('carries on each step the use case its scenario’s tag names, the scenario’s replacing the feature’s', () => {
    const steps = readFeatureSource(`@use-case:mailParcelLeft
Feature: Parcel left

  Scenario: By mail
    When a parcel leaves

  @use-case:tellParcelLeft
  Scenario: Live
    When a parcel leaves
`);

    expect(steps.map((step) => step.useCaseTag)).toEqual([
      { kind: 'named', name: 'mailParcelLeft', line: 1 },
      { kind: 'named', name: 'tellParcelLeft', line: 7 },
    ]);
  });

  it('carries none on the steps of a scenario no tag names a use case for', () => {
    const steps = readFeatureSource(`Feature: Order

  Scenario: Delete
    Given an order exists
`);

    expect(steps.map((step) => step.useCaseTag)).toEqual([{ kind: 'none' }]);
  });
});

describe('findFeatureFiles', () => {
  it('walks the tree in a stable order', () => {
    fs.mkdirSync(path.join(root, 'b'), { recursive: true });
    fs.writeFileSync(path.join(root, 'z.feature'), 'Feature: Z\n');
    fs.writeFileSync(path.join(root, 'b', 'a.feature'), 'Feature: A\n');
    fs.writeFileSync(path.join(root, 'notes.md'), '');

    expect(findFeatureFiles(root).map((f) => path.relative(root, f))).toEqual([
      path.join('b', 'a.feature'),
      'z.feature',
    ]);
  });

  it('returns an empty list for a missing folder', () => {
    expect(findFeatureFiles(path.join(root, 'nulle-part'))).toEqual([]);
  });
});

describe('readFeature — the keyword of a step', () => {
  it('keeps the keyword as written, an And, a But or a star included', () => {
    const steps = readFeatureSource(`Feature: Orders

  Background:
    Given a customer

  Scenario: An order is placed
    Given a book
    Given a pen
    * a coupon
    When the customer orders
    Then the order is placed
    But no mail is sent
`);

    expect(steps.map((step) => step.keyword)).toEqual(['Given', 'Given', 'Given', '*', 'When', 'Then', 'But']);
  });
});
