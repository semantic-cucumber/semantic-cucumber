import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import type { WizardAnswers } from '../../../../../../src/entry-points/lsp/wizards/wizard-walk';
import { definitionWizardOn, exploredFeature, projectAt, type ExploredStart } from './explored-starts';
import { defectsOf } from './path-checks';
import { EXPLORED_PROJECTS } from './starts';
import { ProjectCompiler, projectWith } from './written-project';

/**
 * A definition the authors of demo-shop wrote by hand, taken out of its file and written again by the assistant, the
 * author answering what the removed definition says: what the assistant writes is worth what they wrote.
 */

const translate = createTranslator(CATALOGS.en, 'en');
const orders = EXPLORED_PROJECTS.find((explored) => explored.name === 'orders')!;
const ORDERING_STEPS = path.join(orders.directory, 'test/integration/steps/ordering.steps.ts');
const ORDER_IN_A_STATE: ExploredStart = { before: ['Given Alice is a customer'], step: 'Given Alice has an order "o-2" that is "AWAITING_STOCK"' };

function writtenAgain(start: ExploredStart, removed: string, answers: WizardAnswers) {
  const text = fs.readFileSync(ORDERING_STEPS, 'utf8');
  const from = text.indexOf(removed);
  const to = text.indexOf('\n);', from) + '\n);'.length;
  const project = projectWith(projectAt(orders.directory), new Map([[ORDERING_STEPS, text.slice(0, from) + text.slice(to)]]));
  const walk = definitionWizardOn(project, start, translate).walk(answers);
  return { walk, defects: () => defectsOf(project, new ProjectCompiler(path.join(orders.directory, 'tsconfig.json')), exploredFeature(project, start), walk) };
}

const rowOf = (row: string): WizardAnswers => [
  ['intent', 'data'],
  ['target1', 'ordersDb.tables.orders'],
  ['rows1', row],
  ['more1', 'done'],
  ['file', 'test/integration/steps/ordering.steps.ts'],
];

describe('a definition of orders written again by the assistant', () => {
  const removed = "Given.Fact('{customer} has an order {orderId:string} that is {status:string}')";

  it('reads the actor its scenario presented by the type the project gives it, so that the row may read what a customer has', { timeout: 120_000 }, () => {
    const { walk } = writtenAgain(ORDER_IN_A_STATE, removed, rowOf("{ id: value, customer: actor.email, sku: 'mug-blue', quantity: 1, status: value2, visibility: 'SHOWN' }"));

    expect(walk.preview?.code).toContain("'{customer} has an order");
  });

  it('offers first, and so starts on, the table the step names, the one its first question said it suggests for', { timeout: 120_000 }, () => {
    const { walk } = writtenAgain(ORDER_IN_A_STATE, removed, [['intent', 'data']]);
    const asked = walk.current;

    expect(asked?.kind === 'choice' ? asked.sections.flatMap((section) => section.options)[0]?.id : undefined).toBe('ordersDb.tables.orders');
  });

  it('compiles once the author fills the row as the authors of orders do, the customer read and the status cast to its column', { timeout: 120_000 }, () => {
    const { defects } = writtenAgain(ORDER_IN_A_STATE, removed, rowOf("{ id: value, customer: customer.email, sku: 'mug-blue', quantity: 1, status: value2 as OrderRow['status'], visibility: 'SHOWN' }"));

    expect(defects().compileErrors).toEqual([]);
  });
});
