import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { afterAll, describe, expect, it } from 'vitest';
import type { ObservedCall } from '../../../../../src/entry-points/lsp/wizards/definition/definition-context';
import { definitionWizard, type DefinitionKeyword } from '../../../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import type { WizardStep } from '../../../../../src/entry-points/lsp/protocol';
import type { WizardAnswers } from '../../../../../src/entry-points/lsp/wizards/wizard-walk';
import { fixtureProject, SOURCES, type FixtureFile } from '../../fixture-project';

const translate = createTranslator(CATALOGS.en, 'en');
const roots: string[] = [];
const BARE: FixtureFile[] = [{ path: 'semantics/init.ts', text: "import { initSemantics } from '@semantic-cucumber/cucumber';\n\ninitSemantics({ infra });\n" }];
const REFUND: ObservedCall = { method: 'POST', path: '/orders/:orderId/refunds', operation: 'createRefunds', reads: false };

afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

function observedOn(keyword: DefinitionKeyword, stepText: string, call: ObservedCall, sources: readonly FixtureFile[] = BARE, introduced: ReadonlyMap<string, string> = new Map()) {
  const { root, project } = fixtureProject(sources, []);
  roots.push(root);
  const feature = { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: Composed\n    ${keyword} ${stepText}\n`, line: 3 };
  return { root, wizard: definitionWizard(project, { keyword, stepText, introduced, withDocString: false, feature, observedCall: call }, translate) };
}

const optionIds = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.map((option) => option.id)) : []);

/** The text a file is left with. */
function writtenFile(edit: unknown, root: string, relative: string): string | undefined {
  const uri = uriOf(path.join(root, relative));
  const { documentChanges = [], changes = {} } = edit as { documentChanges?: ({ kind: 'create'; uri: string } | { textDocument: { uri: string }; edits: { newText: string }[] })[]; changes?: Record<string, { newText: string }[]> };
  const written = documentChanges.find((change): change is { textDocument: { uri: string }; edits: { newText: string }[] } => 'textDocument' in change && change.textDocument.uri === uri);
  return written?.edits[0]?.newText ?? changes[uri]?.[0]?.newText;
}

const NEW_PAYMENTS: WizardAnswers = [
  ['observedApiName', 'payments'],
  ['observedDescription', 'Refund the order'],
  ['observedOperation', 'refundOrder'],
];

describe('the definition of a step made of a call a run observed', () => {
  it('asks first the external API it went to, nothing of what the run already told: the verb, the route, whether it reads', () => {
    const { wizard } = observedOn('Then', 'the order "o-1" is refunded', REFUND);

    expect(wizard.walk([]).current).toMatchObject({ id: 'observedApiName', kind: 'text', question: 'Which external API answers POST /orders/:orderId/refunds?' });
  });

  it('offers the external APIs the project declares, and a new one', () => {
    const { wizard } = observedOn('Then', 'the order "o-1" is refunded', REFUND, SOURCES);
    const asked = wizard.walk([]).current;

    expect(asked).toMatchObject({ id: 'observedApi', kind: 'choice' });
    expect(optionIds(asked)).toEqual(['customers']);
    expect(asked?.kind === 'choice' && asked.pinned.map((option) => option.id)).toEqual(['newSystem']);
    expect(wizard.walk([['observedApi', 'newSystem']]).current).toMatchObject({ id: 'observedApiName' });
  });

  it('asks the operation described in a sentence, which cannot be left empty', () => {
    const { wizard } = observedOn('Then', 'the order "o-1" is refunded', REFUND);

    expect(wizard.walk(NEW_PAYMENTS.slice(0, 1)).current).toMatchObject({ id: 'observedDescription', kind: 'text', label: 'Description', question: 'What does this call do? Say it in a sentence.' });
    expect(wizard.check('observedDescription', '  ')).toEqual({ ok: false, message: 'Describe the operation in a sentence: Refund the order' });
    expect(wizard.check('observedDescription', 'Refund the order')).toEqual({ ok: true });
  });

  it('proposes the name of the operation from its description, to confirm or change', () => {
    const { wizard } = observedOn('Then', 'the order "o-1" is refunded', REFUND);

    expect(wizard.walk(NEW_PAYMENTS.slice(0, 2)).current).toMatchObject({ id: 'observedOperation', kind: 'text', value: 'refundTheOrder' });
    expect(wizard.check('observedOperation', 'refund order')).toMatchObject({ ok: false });
  });

  it('declares the new API with the call as a command, described as the author said, and checks in the Then that it was requested', () => {
    const { root, wizard } = observedOn('Then', 'the order "o-1" is refunded', REFUND);
    const done = wizard.walk([...NEW_PAYMENTS, ['file', 'steps/order.steps.ts']]);

    expect(done.current).toBeUndefined();
    expect(writtenFile(done.result?.edit, root, 'semantics/systems/payments.ts')).toBe(
      [
        "import { Operation, Systems } from '@semantic-cucumber/system';",
        '',
        'const refundOrder = Operation.command({',
        "  description: 'Refund the order',",
        "  match: { method: 'POST', path: '/orders/:orderId/refunds' },",
        '});',
        '',
        'export const payments = Systems.ExternalApi.create({',
        "  name: 'payments',",
        '  operations: { refundOrder },',
        '});',
        '',
      ].join('\n'),
    );
    const steps = writtenFile(done.result?.edit, root, 'steps/order.steps.ts') ?? '';
    expect(steps).toContain(').requested(\n  payments.refundOrder,');
    expect(steps).toContain("import { payments } from '../semantics/systems/payments';");
    expect(done.files?.map((file) => [file.path, file.why])).toContainEqual(['semantics/systems/payments.ts', 'Declares the external API payments.']);
  });

  it('adds the operation to an API the project declares, in its own file', () => {
    const { root, wizard } = observedOn('Then', 'the order "o-1" is refunded', REFUND, SOURCES);
    const done = wizard.walk([['observedApi', 'customers'], ['observedDescription', 'Refund the order'], ['observedOperation', 'refundOrder'], ['file', 'steps/order.steps.ts']]);
    const customers = writtenFile(done.result?.edit, root, 'semantics/systems/customers.ts') ?? '';

    expect(customers).toContain("import { Operation, Systems } from '@semantic-cucumber/system';");
    expect(customers).toContain("const refundOrder = Operation.command({\n  description: 'Refund the order',\n  match: { method: 'POST', path: '/orders/:orderId/refunds' },\n});\n\nexport const customers");
    expect(customers).toContain('operations: { addAddress, refundOrder }');
    expect(writtenFile(done.result?.edit, root, 'steps/order.steps.ts')).toContain(').requested(\n  customers.refundOrder,');
    expect(done.files?.map((file) => [file.path, file.why])).toContainEqual(['semantics/systems/customers.ts', 'Adds the operation refundOrder to customers.']);
  });

  it('makes a Given of the call what its mock answers, declared as a query', () => {
    const { root, wizard } = observedOn('Given', 'the order "o-1" can be refunded', REFUND);
    const done = wizard.walk([...NEW_PAYMENTS, ['file', 'steps/order.steps.ts']]);

    expect(writtenFile(done.result?.edit, root, 'semantics/systems/payments.ts')).toContain('const refundOrder = Operation.query({');
    expect(done.preview?.code).toContain('payments.refundOrder,\n  (refundOrder, { value }) => refundOrder.succeedsWith(200, {}),');
  });

  it('reads as the actor a name its scenario presented', () => {
    const { wizard } = observedOn('Given', 'the order "o-1" of Alice can be refunded', REFUND, BARE, new Map([['Alice', 'customer']]));

    expect(wizard.walk([...NEW_PAYMENTS, ['file', 'steps/order.steps.ts']]).preview?.code).toContain("'the order {value:string} of {customer} can be refunded'");
  });
});
