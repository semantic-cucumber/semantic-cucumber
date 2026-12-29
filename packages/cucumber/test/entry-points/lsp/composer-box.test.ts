import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { afterAll, describe, expect, it } from 'vitest';
import { composedFeature } from '../../../src/entry-points/lsp/composer/composed-feature';
import { composerView } from '../../../src/entry-points/lsp/composer/composer-view';
import { uriOf } from '../../../src/entry-points/lsp/workspace/locations';
import { fixtureProject, type FixtureFile } from './fixture-project';

const translate = createTranslator(CATALOGS.en, 'en');

const REFUNDS: FixtureFile[] = [
  { path: 'semantics/actors.ts', text: "import { Actors } from '@semantic-cucumber/cucumber';\nexport class Customer extends Actors.Human {}\nexport class SupportAgent extends Actors.Human {}\n" },
  { path: 'semantics/init.ts', text: "import { initSemantics } from '@semantic-cucumber/cucumber';\ninitSemantics({ actors: { customer: Customer, 'support agent': SupportAgent } });\n" },
  {
    path: 'semantics/use-cases.ts',
    text: "import { UseCases } from '@semantic-cucumber/cucumber';\nexport const refundOrder = UseCases.create({ description: 'Refund an order', http: { route: { method: 'POST', path: '/orders/:id/refund' }, access: 'authenticated', exec: (http, { id }: { id: string }) => http.call({ params: { id } }) } });\n",
  },
  {
    path: 'semantics/orders.db.ts',
    text: "import { Systems, table } from '@semantic-cucumber/system';\nclass OrdersDb extends Systems.SqlDatabase.with({ name: 'db:orders', tables: { orders: table('orders', { key: 'id' }) } }) {}\nexport const ordersDb = OrdersDb.create();\n",
  },
  { path: 'semantics/payments.ts', text: "import { Systems } from '@semantic-cucumber/system';\nexport const payments = Systems.ExternalApi.create({ backend: 'payments', name: 'refunds', operations: { refundPayment } });\n" },
  {
    path: 'steps/steps.ts',
    text: [
      "import { Given, Then, When } from '@semantic-cucumber/cucumber';",
      "When('the clock is frozen', () => {});",
      "Given.Actor('{actorName} is a {actorType}', ({ actorName, actorType }) => Actors.create(actorName, actorType));",
      "Given.Fact('{customer} paid the order {orderId:string}').applyIn(ordersDb, () => {}).applyIn(payments.refundPayment, () => {});",
      "When.ActorPerforms('(the ){actor} refunds the order {orderId:string}', ({ actor, orderId }) => actor.performs(refundOrder, { id: orderId }));",
      "Then.HttpStatus('(the ){actor} receives {int}');",
      "Then.Fact('the order {orderId:string} is refunded').updatedIn(ordersDb.tables.orders, () => {});",
      "Then.Fact('the payment provider is never called').notRequested(payments, immediately());",
      "Then.Result('(the ){actor} sees the refund').of([], (result) => {});",
      "Then.Result('(the ){actor} sees the order').of(viewOrder, (result) => {});",
      '',
    ].join('\n'),
  },
];

const { root, project } = fixtureProject(REFUNDS, []);
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const uri = uriOf(path.join(root, 'features/refunds.feature'));
const FEATURE = 'Feature: Refunds\n\n  Background:\n    Given Alice is a customer\n    And Sam is a support agent\n';
const scenario = (steps: string) => `  Scenario: Support refunds an order\n${steps}`;
const view = (steps: string) => composerView(project, composedFeature(FEATURE, { uri, text: scenario(steps) }), translate);

const composed = view(`    Given Alice paid the order "o-2"
    And the payment provider can refund
    When Sam refunds the order "o-2"
    Then Sam receives 200
    And the order "o-2" is refunded
    And the payment provider is never called
    And the customer is told by mail`);

describe('the Box of a scenario being composed', () => {
  it('puts above the steps that present an actor, those of the background included', () => {
    expect(composed.box.triggers).toEqual({ heading: 'Actors', steps: [0, 1], empty: 'no actor yet' });
  });

  it('makes each other Given an input, naming the systems it sets up', () => {
    expect(composed.box.inputs.steps).toEqual([2, 3]);
    expect(composed.steps[2]?.systems).toMatchObject([{ name: { text: 'ordersDb' } }, { name: { text: 'payments' }, part: 'refundPayment' }]);
  });

  it('puts the When at the centre, its use case named with its routes', () => {
    expect(composed.box.core).toEqual({ heading: 'Use case', steps: [4], empty: 'no When yet' });
    expect(composed.steps[4]?.useCase).toMatchObject({ name: { text: 'Refund an order' }, routes: ['POST /orders/:id/refund'] });
  });

  it('rides a status check on the wire back to the actor', () => {
    expect(composed.box.statuses).toEqual([{ step: 5, code: '200', intention: 'passed' }]);
  });

  it('makes each other Then an output, telling an absence', () => {
    expect(composed.box.outputs.steps).toEqual([6, 7, 8]);
    expect(composed.steps[7]?.absence).toBe(true);
    expect(composed.steps[6]?.absence).toBe(false);
  });

  it('says what each area shows when it has no step', () => {
    const lone = view('    Given Alice paid the order "o-2"');

    expect(lone.box.core).toEqual({ heading: 'Use case', steps: [], empty: 'no When yet' });
    expect(lone.box.outputs).toEqual({ heading: 'Then', steps: [], empty: 'no Then yet' });
  });

  it('tells what a click on a card does, or how to get a card to fill', () => {
    expect(composed.box.hint).toBe('Click a dashed box to fill it.');
    expect(view('    When Sam refunds the order "o-2"').box.hint).toBe('Every step here is defined. Type a new step in the scenario: a step no definition matches is drawn dashed, to fill.');
    expect(view('    When the clock is frozen').box.hint).toBe('Click a plain step to migrate it.');
    expect(view('    When the clock is frozen\n    Then nobody wrote this').box.hint).toBe('Click a dashed box to fill it, a plain step to migrate it.');
  });

  it('names each task after what is left empty: a setup, or what a check reads', () => {
    expect(composed.tasks.map((task) => [task.step, task.text])).toEqual([
      [2, 'Set it up in ordersDb'],
      [2, 'Set it up in payments.refundPayment'],
      [6, 'Write what ordersDb.tables.orders shows'],
    ]);
  });

  it('asks to name the use case a Result reads, the cursor taken inside its list', () => {
    const tasks = view('    When Sam refunds the order "o-2"\n    Then Sam sees the refund').tasks;

    expect(tasks.map((task) => [task.step, task.text, task.command?.command])).toEqual([
      [3, 'Name the use case whose result the step reads', 'semanticCucumber.reveal'],
    ]);
  });

  it('asks to verify the result of the use case a Result names', () => {
    const tasks = view('    When Sam refunds the order "o-2"\n    Then Sam sees the order').tasks;

    expect(tasks.map((task) => [task.step, task.text, task.command?.command])).toEqual([[3, 'Verify the result of viewOrder', 'semanticCucumber.reveal']]);
  });
});
