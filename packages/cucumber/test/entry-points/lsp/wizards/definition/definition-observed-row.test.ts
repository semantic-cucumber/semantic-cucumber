import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { afterAll, describe, expect, it } from 'vitest';
import type { ObservedRow } from '../../../../../src/entry-points/lsp/wizards/definition/definition-context';
import { definitionWizard } from '../../../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import type { WizardStep } from '../../../../../src/entry-points/lsp/protocol';
import { fixtureProject, SOURCES, type FixtureFile } from '../../fixture-project';

const translate = createTranslator(CATALOGS.en, 'en');
const roots: string[] = [];
const BARE: FixtureFile[] = [{ path: 'semantics/init.ts', text: "import { initSemantics } from '@semantic-cucumber/cucumber';\n\ninitSemantics({ infra });\n" }];
const ARCHIVED: ObservedRow = {
  change: 'updated',
  table: 'order',
  key: 'id',
  system: { key: 'db:order', part: 'order' },
  columns: [
    { column: 'id', value: '42', proposed: true },
    { column: 'status', value: 'ARCHIVED', before: 'OPEN', proposed: true },
    { column: 'updated_at', value: '2026-10-18T10:00:05.000Z', before: '2026-10-18T10:00:00.000Z', proposed: false, reason: 'timestamp' },
  ],
};
const HISTORY: ObservedRow = {
  change: 'created',
  table: 'order_history',
  key: 'id',
  columns: [
    { column: 'id', value: 'h-7', proposed: false, reason: 'generated' },
    { column: 'order_id', value: '42', proposed: true },
  ],
};
const AS_PROPOSED = (ids: readonly string[]): [string, string][] => [
  ['observedForm', 'contains'],
  ['observedColumns', JSON.stringify(ids)],
];

afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

function observedOn(stepText: string, row: ObservedRow, sources: readonly FixtureFile[] = SOURCES, introduced: ReadonlyMap<string, string> = new Map()) {
  const { root, project } = fixtureProject(sources, []);
  roots.push(root);
  const feature = { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: Composed\n    Then ${stepText}\n`, line: 3 };
  return { root, wizard: definitionWizard(project, { keyword: 'Then', stepText, introduced, withDocString: false, feature, observedRow: row }, translate) };
}

const optionIds = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.map((option) => option.id)) : []);

function writtenFile(edit: unknown, root: string, relative: string): string | undefined {
  const uri = uriOf(path.join(root, relative));
  const { documentChanges = [], changes = {} } = edit as { documentChanges?: ({ kind: 'create'; uri: string } | { textDocument: { uri: string }; edits: { newText: string }[] })[]; changes?: Record<string, { newText: string }[]> };
  const written = documentChanges.find((change): change is { textDocument: { uri: string }; edits: { newText: string }[] } => 'textDocument' in change && change.textDocument.uri === uri);
  return written?.edits[0]?.newText ?? changes[uri]?.[0]?.newText;
}

describe('the definition of a Then made of a row a run observed', () => {
  it('asks nothing the run told when a view declares the table: first how the row is checked', () => {
    const { wizard } = observedOn('the order "42" is archived', ARCHIVED);
    const asked = wizard.walk([]).current;

    expect(asked).toMatchObject({ id: 'observedForm', kind: 'choice', question: 'How does this Then check the row updated in order?' });
    expect(optionIds(asked)).toEqual(['contains', 'exactly', 'count']);
    expect(asked?.kind === 'choice' && asked.sections.flatMap((section) => section.options.map((option) => option.description))).toEqual(['.should.contain', '.should.containExactly', '.should.haveCount(1)']);
  });

  it('offers each column the run saw, with its value, ticked as proposed; a timestamp and a key the service made say why they are not', () => {
    const { wizard } = observedOn('the order "42" is archived', ARCHIVED);

    expect(wizard.walk([['observedForm', 'contains']]).current).toMatchObject({
      id: 'observedColumns',
      kind: 'checks',
      question: 'Which columns does it check?',
      items: [
        { id: 'id', label: 'id', detail: '42', checked: true },
        { id: 'status', label: 'status', detail: 'OPEN → ARCHIVED', checked: true },
        { id: 'updated_at', label: 'updated_at', detail: '2026-10-18T10:00:00.000Z → 2026-10-18T10:00:05.000Z', checked: false, note: 'a timestamp: another run gives another one' },
      ],
    });
    expect(optionIds(wizard.walk([]).current)).toContain('contains');
  });

  it('checks the columns ticked: the key as a parameter of the phrase, the others as the act left them', () => {
    const { root, wizard } = observedOn('the order "42" is archived', ARCHIVED);
    const done = wizard.walk([...AS_PROPOSED(['id', 'status']), ['file', 'steps/order.steps.ts']]);
    const steps = writtenFile(done.result?.edit, root, 'steps/order.steps.ts') ?? '';

    expect(steps).toContain("'the order {id:string} is archived'");
    expect(steps).toContain(".updatedIn(\n  orderDb.tables.order,\n  (updated, { id }) => updated.should.contain({ after: { id, status: 'ARCHIVED' } }),\n)");
    expect(steps).toContain("import { When, Then } from '@semantic-cucumber/cucumber';");
    expect(done.trail.map((entry) => entry.answer)).toContain('id, status');
  });

  it('checks exactly the rows the act changed, nothing else, when the author says so', () => {
    const { wizard } = observedOn('the order "42" is archived', ARCHIVED);
    const done = wizard.walk([['observedForm', 'exactly'], ['observedColumns', '["id","status"]'], ['file', 'steps/order.steps.ts']]);

    expect(done.preview?.code).toContain("(updated, { id }) => updated.should.containExactly([{ after: { id, status: 'ARCHIVED' } }])");
  });

  it('counts the rows, asking no column', () => {
    const { wizard } = observedOn('the order "42" is archived', ARCHIVED);

    expect(wizard.walk([['observedForm', 'count']]).current).toMatchObject({ id: 'file' });
    expect(wizard.walk([['observedForm', 'count'], ['file', 'steps/order.steps.ts']]).preview?.code).toContain('(updated, { id }) => updated.should.haveCount(1)');
  });

  it('leaves the check to write when no column is ticked', () => {
    const { wizard } = observedOn('the order "42" is archived', ARCHIVED);

    expect(wizard.walk([['observedForm', 'contains'], ['observedColumns', '[]'], ['file', 'steps/order.steps.ts']]).preview?.code).toContain('(updated, { id }) => {');
  });

  it('asks which view holds a table none declares, among the databases of the project, or a new one', () => {
    const { wizard } = observedOn('the history of the order "42" is kept', HISTORY);
    const asked = wizard.walk([]).current;

    expect(asked).toMatchObject({ id: 'observedView', kind: 'choice', question: 'Which database view holds the table order_history?' });
    expect(optionIds(asked)).toEqual(['orderDb']);
    expect(asked?.kind === 'choice' && asked.pinned.map((option) => option.id)).toEqual(['newSystem']);
  });

  it('adds the table to the view chosen, with its key, and checks the row created there', () => {
    const { root, wizard } = observedOn('the history of the order "42" is kept', HISTORY);
    const done = wizard.walk([['observedView', 'orderDb'], ...AS_PROPOSED(['order_id']), ['file', 'steps/order.steps.ts']]);

    expect(writtenFile(done.result?.edit, root, 'semantics/domains/order/views/order.db.ts')).toContain("orderHistory: table<OrderHistoryRow>('order_history', { key: 'id' })");
    expect(writtenFile(done.result?.edit, root, 'steps/order.steps.ts')).toContain('.createdIn(\n  orderDb.tables.orderHistory,\n  (created, { value }) => created.should.contain({ order_id: value }),\n)');
    expect(done.files?.map((file) => [file.path, file.why])).toContainEqual(['semantics/domains/order/views/order.db.ts', 'Adds the table order_history to orderDb.']);
  });

  it('declares a new view holding the table when the project has no database, its name asked', () => {
    const { root, wizard } = observedOn('the history of the order "42" is kept', HISTORY, BARE);

    expect(wizard.walk([]).current).toMatchObject({ id: 'observedViewName', kind: 'text' });
    expect(wizard.check('observedViewName', 'order history')).toMatchObject({ ok: false });
    const done = wizard.walk([['observedViewName', 'orders'], ...AS_PROPOSED(['order_id']), ['file', 'steps/order.steps.ts']]);
    const declared = done.files?.find((file) => file.why === 'Declares the SQL database ordersDb.');

    expect(declared).toBeDefined();
    expect(writtenFile(done.result?.edit, root, 'steps/order.steps.ts')).toContain('ordersDb.tables.orderHistory');
  });
});

describe('the phrase of a Then made of a row a run observed', () => {
  it('reads as the actor a name its scenario presented', () => {
    const { wizard } = observedOn('the order "42" of Alice is archived', ARCHIVED, SOURCES, new Map([['Alice', 'customer']]));

    expect(wizard.walk([['observedForm', 'count'], ['file', 'steps/order.steps.ts']]).preview?.code).toContain("'the order {id:string} of {customer} is archived'");
  });
});
