import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { afterAll, describe, expect, it } from 'vitest';
import { composedFeature } from '../../../../src/entry-points/lsp/composer/composed-feature';
import { composerView } from '../../../../src/entry-points/lsp/composer/composer-view';
import { uriOf } from '../../../../src/entry-points/lsp/workspace/locations';
import type { ComposedScenario } from '../../../../src/entry-points/lsp/protocol';
import { fixtureProject, SOURCES } from '../fixture-project';

const translate = createTranslator(CATALOGS.en, 'en');
const ACTOR_IS = { path: 'steps/actor.steps.ts', text: "import { Given } from '@semantic-cucumber/cucumber';\nGiven.Actor('{actorName} is a {actorType}', ({ actorName, actorType }) => Actors.create(actorName, actorType));\n" };
const { root, project } = fixtureProject([...SOURCES, ACTOR_IS], []);

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const uri = uriOf(path.join(root, 'features/order/new.feature'));
const BACKGROUND = 'Feature: Orders\n\n  Background:\n    Given nothing special\n';
const SCENARIO = `  Scenario: A customer deletes an order
    Given a shared order exists
    And customers adds the address
    And nobody wrote this step
    When a customer deletes the order "42"
    Then the order "42" is archived
    And the address is added
    But the clock is frozen`;

const view = (text: string, written = BACKGROUND, line?: number) => {
  const scenario: ComposedScenario = { uri, text, ...(line === undefined ? {} : { line }) };
  return composerView(project, composedFeature(written, scenario), translate);
};
const composed = view(SCENARIO);
const step = (text: string) => composed.steps.find((candidate) => candidate.text === text)!;
const fillOf = (stepLine: number) => ({ kind: 'definition', composed: { uri, text: SCENARIO, step: stepLine } });

describe('a scenario being composed', () => {
  it('is named by its heading', () => {
    expect(composed.title).toBe('A customer deletes an order');
  });

  it('reads each step with the keyword of its role, And and But following the one above, the background first', () => {
    expect(composed.steps.map((candidate) => [candidate.line, candidate.keyword, candidate.fromBackground])).toEqual([
      [3, 'Given', true],
      [1, 'Given', false],
      [2, 'Given', false],
      [3, 'Given', false],
      [4, 'When', false],
      [5, 'Then', false],
      [6, 'Then', false],
      [7, 'Then', false],
    ]);
  });

  it('shows what the analysis knows of a defined step: what it does and the parts of the systems it touches', () => {
    expect(step('a shared order exists')).toMatchObject({
      state: 'semantic',
      type: 'State set up',
      systems: [
        { name: { text: 'orderDb' }, kind: 'SqlDatabase', kindLabel: 'SQL database' },
        { name: { text: 'liveOrders' }, kind: 'Observable', kindLabel: 'Observable' },
      ],
    });
    expect(step('a shared order exists').systems[0]?.name.link?.command).toBe('semanticCucumber.reveal');
    expect(step('the order "42" is archived').systems).toMatchObject([{ name: { text: 'orderDb' }, kind: 'SqlDatabase', part: 'table order · updated' }]);
  });

  it('tells a Given that stubs an external API from one that sets a state up', () => {
    expect(step('customers adds the address').type).toBe('Stubbed dependency');
  });

  it('names the use case a When performs, leading to its declaration, with its routes', () => {
    expect(view('  Scenario: s\n    When a customer lists the orders').steps[1]?.useCase).toEqual({
      name: { text: 'List the orders', link: { title: '', command: 'semanticCucumber.reveal', arguments: [{ location: { uri: uriOf(path.join(root, 'semantics/domains/order/use-cases.ts')), range: { start: { line: 2, character: 0 }, end: { line: 2, character: 0 } } } }] } },
      routes: ['GET /v1/orders'],
    });
  });

  it('links a defined step to its definition', () => {
    expect(step('a customer deletes the order "42"').definition).toMatchObject({ text: 'steps/order.steps.ts:3', link: { command: 'semanticCucumber.reveal' } });
  });

  it('offers to create the definition of a step none matches, from the scenario composed', () => {
    expect(step('nobody wrote this step')).toMatchObject({ state: 'undefined', type: 'to define', mark: 'fill', systems: [] });
    expect(step('nobody wrote this step').definition).toBeUndefined();
    expect(step('nobody wrote this step').fill).toEqual({ title: 'Create its definition', command: 'semanticCucumber.startWizard', arguments: [fillOf(3)] });
  });

  it('offers to migrate a plain step, never to fill it beside its definition', () => {
    expect(step('the clock is frozen')).toMatchObject({ state: 'plain', type: 'plain step, to migrate', mark: 'migrate' });
    expect(step('the clock is frozen').fill).toEqual({ title: 'Migrate it', command: 'semanticCucumber.startWizard', arguments: [fillOf(7)] });
    expect(step('a shared order exists').fill).toBeUndefined();
  });

  it('marks a step done, or done but for what its code leaves to write', () => {
    expect(step('a customer deletes the order "42"').mark).toBe('done');
    expect(step('a shared order exists').mark).toBe('partial');
  });

  it('shows the background read only: no mark, nothing to fill from the composer', () => {
    expect(step('nothing special')).toMatchObject({ state: 'undefined', fromBackground: true });
    expect(step('nothing special').mark).toBeUndefined();
    expect(step('nothing special').fill).toBeUndefined();
  });

  it('migrates a plain step of the background where the feature holds it: it plays in every scenario', () => {
    const written = 'Feature: f\n\n  Background:\n    Given the clock is frozen\n';
    const frozen = view('  Scenario: s\n    When a customer lists the orders', written).steps[0];

    expect(frozen).toMatchObject({ text: 'the clock is frozen', fromBackground: true, state: 'plain' });
    expect(frozen?.fill?.arguments).toEqual([{ kind: 'definition', at: { uri, range: { start: { line: 3, character: 0 }, end: { line: 3, character: 0 } } } }]);
  });

  it("leaves an outline's step unjudged while it holds placeholders", () => {
    const outline = view('  Scenario Outline: A customer lists <what>\n    When a customer lists the <what>\n\n    Examples:\n      | what   |\n      | orders |');

    expect(outline.steps.at(-1)).toMatchObject({ text: 'a customer lists the <what>', state: 'unjudged', type: 'judged on its examples' });
    expect(outline.steps.at(-1)?.fill).toBeUndefined();
  });

  it('warns of a name a defined step takes as its actor that no step before presented, with the way to present it', () => {
    const text = '  Scenario: s\n    Given Marie is a customer\n    When Marie lists the orders\n    And Paul lists the orders\n    And a merchandiser lists the orders';
    const steps = view(text).steps;

    expect(steps.map((candidate) => candidate.warning)).toEqual([undefined, undefined, undefined, 'Paul is not presented in this scenario', undefined]);
    expect(steps[3]?.present).toEqual({ title: 'Present Paul', command: 'semanticCucumber.startWizard', arguments: [{ kind: 'presentation', composed: { uri, text, step: 3 } }] });
  });

  it('lists what the code of its steps leaves to write, each task leading to its place', () => {
    const facets = project.textOf(path.join(root, 'steps/state.steps.ts')).split('\n');
    const line = facets.findIndex((written) => written.includes('a shared order exists'));
    const first = facets[line]!.indexOf('{}');
    const second = facets[line]!.indexOf('{}', first + 1);
    const stateFile = uriOf(path.join(root, 'steps/state.steps.ts'));
    const reveal = (character: number) => ({ location: { uri: stateFile, range: { start: { line, character }, end: { line, character } } } });

    expect(composed.tasks).toEqual([
      { step: 1, text: 'Set it up in orderDb', command: { title: 'Set it up in orderDb', command: 'semanticCucumber.reveal', arguments: [reveal(first + 1)] } },
      { step: 1, text: 'Set it up in liveOrders', command: { title: 'Set it up in liveOrders', command: 'semanticCucumber.reveal', arguments: [reveal(second + 1)] } },
    ]);
  });

  it('offers to add a new scenario to the feature, or to update the one it edits', () => {
    const written = `${BACKGROUND}\n${SCENARIO}\n`;

    expect(composed.write).toBe('Add to the feature');
    expect(view(SCENARIO, written, 6).write).toBe('Update the scenario');
  });
});

describe('a scenario composed to migrate it from what a run observed', () => {
  it('offers to run it to see what it touches while it has plain steps and no run observed it, naming the use case its When plays', () => {
    expect(composed.observe).toEqual({ label: 'Run this scenario to see what it touches', playing: 'Delete an order' });
    expect(view('  Scenario: s\n    When a customer lists the orders').observe).toBeUndefined();
  });

  it('takes the use case its @use-case tag names for one its When plays: a When an event triggers performs none, the tag says it', () => {
    const tagged = (tags: string, scenarioTags: string) => {
      const written = `${tags}Feature: Orders\n\n${scenarioTags}  Scenario: s\n    Given the clock is frozen\n    When nobody wrote this one either\n`;
      const heading = written.split('\n').findIndex((line) => line.startsWith('  Scenario'));
      return view('  Scenario: s\n    Given the clock is frozen\n    When nobody wrote this one either', written, heading).observe;
    };

    expect(tagged('', '  @use-case:listOrders\n')).toEqual({ label: 'Run this scenario to see what it touches', playing: 'List the orders' });
    expect(tagged('@use-case:deleteOrder\n', '')).toEqual({ label: 'Run this scenario to see what it touches', playing: 'Delete an order' });
    expect(tagged('@use-case:deleteOrder\n', '  @smoke @use-case:listOrders\n')).toMatchObject({ playing: 'List the orders' });
  });

  it('names a use case the tag names but the project does not declare by its name', () => {
    expect(view('  Scenario: s\n    Given the clock is frozen\n    When nobody wrote this one', 'Feature: Orders\n\n  @use-case:closeTheBooks\n  Scenario: s\n    Given the clock is frozen\n    When nobody wrote this one\n', 3).observe).toEqual({ label: 'Run this scenario to see what it touches', playing: 'closeTheBooks' });
  });

  it('gives what the observed run touched and the badge of each box, and no longer offers to run it', () => {
    const observed = {
      steps: [
        {
          line: 6,
          text: 'a shared order exists',
          phase: 'given' as const,
          fromBackground: false,
          touched: [{ kind: 'row' as const, database: 'default', table: 'order_history', change: 'created' as const, after: { order: '42' } }],
        },
      ],
    };
    const scenario: ComposedScenario = { uri, text: SCENARIO };
    const observedView = composerView(project, composedFeature(BACKGROUND, scenario), translate, observed);

    expect(observedView.observe).toBeUndefined();
    expect(observedView.observation?.placed.map(({ line, items }) => [line, items.map((item) => item.title)])).toEqual([[1, ['order_history · row created']]]);
    expect(observedView.steps.find((candidate) => candidate.text === 'a shared order exists')?.badge).toEqual({ blocking: 1, proposed: 0 });
  });
});

