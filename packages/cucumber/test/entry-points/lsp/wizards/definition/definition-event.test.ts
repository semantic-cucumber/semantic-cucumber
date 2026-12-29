import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { walkRecap } from '../../../../../src/entry-points/lsp/wizards/wizard-walk';
import { definitionWizard } from '../../../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import type { WizardStep } from '../../../../../src/entry-points/lsp/protocol';
import type { WizardAnswers } from '../../../../../src/entry-points/lsp/wizards/wizard-walk';
import { fixtureProject, SOURCES } from '../../fixture-project';

const EVENTS = [
  {
    path: 'semantics/messages/payments.ts',
    text: `
      import { Messages } from '@semantic-cucumber/cucumber';

      export interface OrderPaid {
        readonly orderId: string;
      }

      export const orderPaid = Messages.create<OrderPaid>({ topic: 'payments', name: 'OrderPaid' });
    `,
  },
  {
    path: 'semantics/messages/inventory.ts',
    text: `
      import { Messages } from '@semantic-cucumber/cucumber';

      export const stockLow = Messages.create<{ sku: string }>({ topic: 'stock', name: 'StockLow' });
    `,
  },
];

const { root, project } = fixtureProject([...SOURCES, ...EVENTS]);
const { root: bareRoot, project: bare } = fixtureProject();
const translate = createTranslator(CATALOGS.en, 'en');
const ORDER_STEPS = path.join(root, 'steps/order.steps.ts');
const PAYMENTS = path.join(root, 'semantics/messages/payments.ts');

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(bareRoot, { recursive: true, force: true });
});

const STEP = 'the shop receives an order paid event:';
const wizard = (inProject = project, projectRoot = root) => {
  const feature = path.join(projectRoot, 'features/order/new.feature');
  const lines = ['Feature: New', '', '  Scenario: Paid', `    When ${STEP}`, '      """', '      {}', '      """', ''];
  return definitionWizard(inProject, { keyword: 'When', stepText: STEP, introduced: new Map(), withDocString: true, feature: { uri: uriOf(feature), text: lines.join('\n'), line: 3 } }, translate);
};
const changesOf = (edit: unknown) => (edit as { changes: Record<string, { newText: string }[]> }).changes;
const options = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.map((section) => [section.label, section.options.map((option) => [option.id, option.description])]) : []);
const recalled = (answers: WizardAnswers) => wizard().walk(answers).trail.map((entry) => entry.recalled);

const RECEIVED: WizardAnswers = [['operation', 'MessageReceived']];
const NEW_REFUND: WizardAnswers = [...RECEIVED, ['event', 'new'], ['eventProducer', 'payments'], ['eventTopic', 'payments'], ['eventId', 'RefundIssued'], ['eventConstant', 'refundIssued']];

describe('receiving a message the project declares', () => {
  it('asks which message, grouped by the service that publishes it, a new one pinned', () => {
    const event = wizard().walk(RECEIVED).current;

    expect(event).toMatchObject({ id: 'event', question: 'Which message is received?' });
    expect(options(event)).toEqual([
      ['inventory', [['stockLow', 'StockLow · stock']]],
      ['payments', [['orderPaid', 'OrderPaid · payments']]],
    ]);
    expect(event?.kind === 'choice' && event.pinned.map((option) => option.label)).toEqual(['New message…']);
  });

  it('delivers it with the DocString, imported from the file that declares it', () => {
    const walk = wizard().walk([...RECEIVED, ['event', 'orderPaid'], ['file', 'steps/order.steps.ts']]);
    const written = changesOf(walk.result?.edit)[uriOf(ORDER_STEPS)]?.[0]?.newText ?? '';

    expect(recalled([...RECEIVED, ['event', 'orderPaid']]).at(-1)).toBe('Delivers orderPaid');
    expect(walk.preview?.code).toContain('(incoming, { docString }) => incoming.deliver(orderPaid, docString),');
    expect(written).toContain("import { orderPaid } from '../semantics/messages/payments';");
  });
});

describe('receiving a message the project does not declare yet', () => {
  it('asks the service that publishes it, its topic among that service’s, its name on the wire, then its constant', () => {
    const producer = wizard().walk([...RECEIVED, ['event', 'new']]).current;
    const topic = wizard().walk(NEW_REFUND.slice(0, 3)).current;
    const id = wizard().walk(NEW_REFUND.slice(0, 4)).current;
    const constant = wizard().walk(NEW_REFUND.slice(0, 5)).current;

    expect(producer).toMatchObject({ id: 'eventProducer', question: 'Which service publishes it?' });
    expect(options(producer)).toEqual([[undefined, [['inventory', undefined], ['payments', undefined]]]]);
    expect(topic).toMatchObject({ id: 'eventTopic', question: 'On which topic or channel?' });
    expect(options(topic)).toEqual([[undefined, [['payments', undefined]]]]);
    expect(id).toMatchObject({ id: 'eventId', question: 'Its name on the wire' });
    expect(constant).toMatchObject({ id: 'eventConstant', value: 'refundIssued' });
  });

  it('refuses a name on the wire the topic already carries, and a constant already taken', () => {
    const asked = wizard();

    expect(asked.check('eventId', 'Refund Issued')).toEqual({ ok: false, message: 'A name without spaces, as on the wire: StockLow' });
    expect(asked.check('eventConstant', 'stockLow')).toEqual({ ok: false, message: 'stockLow is already a message, in semantics/messages/inventory.ts' });
    expect(asked.check('eventConstant', 'refund issued')).toEqual({ ok: false, message: 'A constant name: stockLow' });
    expect(asked.check('eventConstant', 'refundIssued')).toEqual({ ok: true });
  });

  it('refuses a name on the wire already declared on the topic chosen', () => {
    const asked = wizard();
    asked.walk(NEW_REFUND.slice(0, 4));

    expect(asked.check('eventId', 'OrderPaid')).toEqual({ ok: false, message: 'payments already carries OrderPaid: orderPaid, in semantics/messages/payments.ts' });
    expect(asked.check('eventId', 'StockLow')).toEqual({ ok: true });
  });

  it('tells the message declared on the way one level in, with where it stands while it is declared', () => {
    const declaring = wizard().walk(NEW_REFUND.slice(0, 4));
    const declared = wizard().walk(NEW_REFUND);

    expect(walkRecap(declaring.trail, declaring.current).heading).toBe('Declaring the message — Name on the wire (3/4)');
    expect(walkRecap(declared.trail, declared.current).lines.slice(1).map((line) => [line.text, line.depth ?? 0])).toEqual([
      ['Delivers a new message', 0],
      ['Published by payments', 1],
      ['On payments', 1],
      ['Named RefundIssued on the wire', 1],
      ['Declared as refundIssued', 1],
    ]);
  });

  it('declares it at the end of its producer’s file, its payload type empty, and delivers it', () => {
    const walk = wizard().walk([...NEW_REFUND, ['file', 'steps/order.steps.ts']]);
    const changes = changesOf(walk.result?.edit);

    expect(recalled(NEW_REFUND).slice(1)).toEqual(['Delivers a new message', 'Published by payments', 'On payments', 'Named RefundIssued on the wire', 'Declared as refundIssued']);
    expect(changes[uriOf(PAYMENTS)]?.[0]?.newText).toContain(
      "export const orderPaid = Messages.create<OrderPaid>({ topic: 'payments', name: 'OrderPaid' });\n\nexport interface RefundIssued {}\n\nexport const refundIssued = Messages.create<RefundIssued>({ topic: 'payments', name: 'RefundIssued' });\n",
    );
    expect(changes[uriOf(ORDER_STEPS)]?.[0]?.newText).toContain("import { refundIssued } from '../semantics/messages/payments';");
    expect(walk.files?.map((file) => [file.path, file.why])).toContainEqual(['semantics/messages/payments.ts', 'Declares the message refundIssued.']);
  });

  it('asks a new service and a new topic typed, and starts its file', () => {
    const walk = wizard().walk([...RECEIVED, ['event', 'new'], ['eventProducer', 'new'], ['newProducer', 'refunds'], ['newTopic', 'refunds'], ['eventId', 'RefundIssued'], ['eventConstant', 'refundIssued'], ['file', 'steps/order.steps.ts']]);
    const created = uriOf(path.join(root, 'semantics/messages/refunds.ts'));

    expect(wizard().walk([...RECEIVED, ['event', 'new'], ['eventProducer', 'new'], ['newProducer', 'refunds']]).current).toMatchObject({ id: 'newTopic', kind: 'text' });
    expect((walk.result?.edit as { documentChanges: unknown[] }).documentChanges).toContainEqual({ kind: 'create', uri: created });
  });

  it('goes straight to a new message in a project that declares none', () => {
    expect(wizard(bare, bareRoot).walk(RECEIVED).current).toMatchObject({ id: 'newProducer', kind: 'text' });
  });
});
