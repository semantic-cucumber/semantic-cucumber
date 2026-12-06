import type { MessageKey, Translator } from '../../../../../i18n';
import type { SystemSite } from '../../../../../analysis/declarations/system-sites';
import type { FactCheck, ThenSpec } from '../../../../../authoring/templates/definition-source';
import { camelCase, kebabCase } from '../../../../../authoring/planning/naming';
import { phrasePattern, type InferredPhrase } from '../../../../../authoring/planning/phrase-inference';
import { declarationFile } from '../../../../../authoring/planning/plan';
import { addTableToView, specifierFrom } from '../../../../../authoring/source/registration';
import { databaseViewSource, databaseViewVariable, tableParts } from '../../../../../authoring/templates/templates';
import { LIBRARY, type DefinitionContext, type ObservedColumn, type ObservedRow, type Shaped } from '../definition-context';
import { touchingSystem } from '../definition-systems';
import type { EditorProject } from '../../../workspace/editor-project';
import { uriOf } from '../../../workspace/locations';
import { NEW_SYSTEM, newSystemOption, semanticsDirOf, type SystemDeclared } from '../systems/system-declaration';
import { tickedIds, type AskedStep } from '../../wizard-walk';
import { stepPhrase } from '../step-phrase';

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const VIEW = 'observedView';
const VIEW_NAME = 'observedViewName';
const FORM = 'observedForm';
const COLUMNS = 'observedColumns';

type CheckForm = 'contains' | 'exactly' | 'count';
const VERIFICATION_OF_FORM: Readonly<Record<CheckForm, string>> = { contains: '.should.contain', exactly: '.should.containExactly', count: '.should.haveCount(1)' };
const VERB_OF_CHANGE: Readonly<Record<ObservedRow['change'], FactCheck>> = { created: 'createdIn', updated: 'updatedIn', removed: 'removedFrom' };

/** Where the table is read from: the view declaring it, or the one it is declared in on the way. */
interface TableHeld {
  readonly expression: string;
  readonly variable: string;
  readonly file: string;
  readonly site?: SystemSite;
  readonly declared?: SystemDeclared;
}

/**
 * A Then made of a row a run observed the act change: the table, the change and the values are known, so only
 * the view holding a table none declares is asked. The key the step writes becomes a parameter of the phrase.
 */
export function observedRowShaped(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, row: ObservedRow, translate: Translator): Shaped {
  const phrase = keyNamed(stepPhrase(project, context), row);
  const held = tableHeld(ask, project, row, translate);
  const form = ask(formStep(row, translate)) as CheckForm;
  const checked = form === 'count' ? [] : columnsTicked(row, ask(columnsStep(row, translate)));
  const checkedBy = form === 'count' ? `${row.change}${VERIFICATION_OF_FORM.count}` : checked.length === 0 ? undefined : verification(form, row.change, checked, phrase);
  const spec: ThenSpec = {
    keyword: 'Then',
    pattern: phrasePattern(phrase),
    slots: phrase.slots,
    operation: VERB_OF_CHANGE[row.change],
    target: { expression: held.expression, parameter: row.change, isOperation: false },
    ...(checkedBy === undefined ? {} : { checkedBy }),
  };
  return {
    spec,
    ...(held.site === undefined ? {} : { relation: touchingSystem(project, held.site, translate) }),
    ...(held.declared === undefined ? {} : { declaresSystems: [held.declared] }),
    imports: (file, source) => [
      { name: 'Then', specifier: LIBRARY },
      { name: held.variable, specifier: specifierFrom(file, held.file, source) },
    ],
  };
}

/** What is typed for the table: the name of a new view, which the code can use and the project does not hold yet. */
export function observedRowCheck(project: EditorProject, step: string, value: string, translate: Translator): { ok: boolean; message?: string } | undefined {
  if (step !== VIEW_NAME) return undefined;
  const typed = value.trim();
  if (!IDENTIFIER.test(typed)) return { ok: false, message: translate('editor.wizard.definition.newSystem.systemName.invalid') };
  const taken = project.systems.some((system) => system.variable === databaseViewVariable(kebabCase(typed)));
  return taken ? { ok: false, message: translate('editor.wizard.definition.newSystem.systemName.taken', { name: typed }) } : { ok: true };
}

/** The slot holding the key's value is named after the key's column. */
function keyNamed(phrase: InferredPhrase, row: ObservedRow): InferredPhrase {
  const key = row.columns.find((column) => column.column === row.key && column.proposed);
  if (key === undefined) return phrase;
  const name = camelCase(key.column);
  if (phrase.slots.some((slot) => slot.name === name && slot.value !== key.value)) return phrase;
  return { ...phrase, slots: phrase.slots.map((slot) => (slot.value === key.value ? { ...slot, name } : slot)) };
}

/** The columns ticked, in the order the row holds them. */
function columnsTicked(row: ObservedRow, answer: string): ObservedColumn[] {
  const ticked = tickedIds(answer);
  return row.columns.filter((column) => ticked.includes(column.column));
}

/** `updated.should.contain({ after: { id, status: 'ARCHIVED' } })`: each value the step writes is its slot, the others as the act left them. */
function verification(form: Exclude<CheckForm, 'count'>, change: ObservedRow['change'], columns: readonly ObservedColumn[], phrase: InferredPhrase): string {
  const values = `{ ${columns.map((column) => entryOf(column, phrase)).join(', ')} }`;
  const expected = change === 'updated' ? `{ after: ${values} }` : values;
  return `${change}${VERIFICATION_OF_FORM[form]}(${form === 'exactly' ? `[${expected}]` : expected})`;
}

function entryOf(column: ObservedColumn, phrase: InferredPhrase): string {
  const property = IDENTIFIER.test(column.column) ? column.column : `'${column.column}'`;
  const slot = phrase.slots.find((candidate) => candidate.value === column.value);
  if (slot !== undefined) return slot.name === column.column ? slot.name : `${property}: ${slot.name}`;
  return `${property}: '${column.value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function formStep(row: ObservedRow, translate: Translator): AskedStep {
  const option = (id: CheckForm) => ({ id, label: translate(`editor.wizard.definition.observedRow.form.${id}` as MessageKey), description: VERIFICATION_OF_FORM[id], tags: [] });
  return {
    kind: 'choice',
    id: FORM,
    label: translate('editor.wizard.definition.observedRow.form.label'),
    question: translate('editor.wizard.definition.observedRow.form.question', { change: translate(`editor.observed.row.${row.change}` as MessageKey), table: row.table }),
    sections: [{ options: [option('contains'), option('exactly'), option('count')] }],
    pinned: [],
    filters: [],
    recall: (told) => told,
  };
}

function columnsStep(row: ObservedRow, translate: Translator): AskedStep {
  return {
    kind: 'checks',
    id: COLUMNS,
    label: translate('editor.wizard.definition.observedRow.columns.label'),
    question: translate('editor.wizard.definition.observedRow.columns.question'),
    hint: translate('editor.wizard.definition.observedRow.columns.hint'),
    items: row.columns.map((column) => ({
      id: column.column,
      label: column.column,
      detail: column.before === undefined ? column.value : `${column.before} → ${column.value}`,
      ...(column.reason === undefined ? {} : { note: translate(`editor.wizard.definition.observedRow.columns.${column.reason}` as MessageKey) }),
      checked: column.proposed,
    })),
    recall: (told) => (told === '' ? translate('editor.wizard.definition.observedRow.columns.none') : translate('editor.wizard.definition.observedRow.columns.recall', { columns: told })),
  };
}

function tableHeld(ask: (step: AskedStep) => string, project: EditorProject, row: ObservedRow, translate: Translator): TableHeld {
  const site = row.system === undefined ? undefined : project.systems.find((system) => system.canonicalName === row.system!.key);
  if (site !== undefined && row.system?.part !== undefined) return { expression: `${site.variable}.tables.${row.system.part}`, variable: site.variable, file: site.file, site };
  const views = project.systems.filter((system) => system.kind === 'SqlDatabase');
  const chosen = views.length === 0 ? NEW_SYSTEM : ask(viewStep(views, row.table, translate));
  const existing = views.find((view) => view.variable === chosen);
  const part = tableParts(row.table, 'sql', row.key).key;
  if (existing !== undefined) return { expression: `${existing.variable}.tables.${part}`, variable: existing.variable, file: existing.file, site: existing, declared: addedTo(project, existing, row, translate) };
  const declared = newView(project, ask(viewNameStep(row.table, translate)).trim(), row, translate);
  return { expression: `${declared.variable}.tables.${part}`, variable: declared.variable, file: declared.file, declared };
}

function addedTo(project: EditorProject, view: SystemSite, row: ObservedRow, translate: Translator): SystemDeclared {
  const before = project.textOf(view.file);
  const after = addTableToView(before, row.table, row.key) ?? before;
  return {
    target: `${view.variable}.tables.${tableParts(row.table).key}`,
    variable: view.variable,
    kind: 'SqlDatabase',
    file: view.file,
    files: after === before ? [] : [{ uri: uriOf(view.file), before, after, why: translate('editor.wizard.files.tableAdded', { table: row.table, view: view.variable }) }],
  };
}

function newView(project: EditorProject, name: string, row: ObservedRow, translate: Translator): SystemDeclared {
  const view = kebabCase(name);
  const variable = databaseViewVariable(view);
  const file = declarationFile({ kind: 'view', view, store: 'sql' }, semanticsDirOf(project));
  return {
    target: `${variable}.tables.${tableParts(row.table).key}`,
    variable,
    kind: 'SqlDatabase',
    file,
    files: [{ uri: uriOf(file), after: databaseViewSource(view, row.table, '  ', 'sql', undefined, row.key), why: translate('editor.wizard.files.system', { noun: translate('editor.wizard.definition.newSystem.kindNoun.SqlDatabase'), variable }) }],
  };
}

function viewStep(views: readonly SystemSite[], table: string, translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: VIEW,
    label: translate('editor.wizard.definition.observedRow.view.label'),
    question: translate('editor.wizard.definition.observedRow.view.question', { table }),
    sections: [{ options: views.map((view) => ({ id: view.variable, label: view.variable, description: view.canonicalName ?? '', intention: 'system' as const, tags: [] })) }],
    pinned: [newSystemOption(translate)],
    filters: [],
    recall: (told, answer) => (answer === NEW_SYSTEM ? '' : translate('editor.wizard.definition.observedRow.view.recall', { table, view: told })),
  };
}

function viewNameStep(table: string, translate: Translator): AskedStep {
  return {
    kind: 'text',
    id: VIEW_NAME,
    label: translate('editor.wizard.definition.observedRow.viewName.label'),
    question: translate('editor.wizard.definition.observedRow.viewName.question', { table }),
    hint: translate('editor.wizard.definition.observedRow.viewName.hint'),
    example: 'orders',
    value: '',
    chips: [],
    multiline: false,
    recall: (told) => translate('editor.wizard.definition.observedRow.viewName.recall', { table, told: told.trim() }),
  };
}
