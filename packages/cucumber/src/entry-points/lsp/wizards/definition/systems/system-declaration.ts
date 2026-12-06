import fs from 'node:fs';
import path from 'node:path';
import type { MessageKey, Translator } from '../../../../../i18n';
import { camelCase, kebabCase, systemNameOf } from '../../../../../authoring/planning/naming';
import { declarationFile } from '../../../../../authoring/planning/plan';
import { databaseViewSource, databaseViewVariable, systemSource, STORE_SHAPES, tableParts, type DeclaredOperation } from '../../../../../authoring/templates/templates';
import type { DefinitionTarget } from '../../../../../authoring/templates/definition-source';
import type { EditorProject } from '../../../workspace/editor-project';
import { uriOf } from '../../../workspace/locations';
import type { WizardOption } from '../../../protocol';
import { sketching, type AskedStep, type StepGroup, type WizardAnswers } from '../../wizard-walk';
import type { FileWritten } from '../../../workspace/workspace-edits';
import { drafted, UNANSWERED } from '../../draft-source';
import { routeOverlaps, type DeclaredRoute } from '../../../../../vocabulary/route-overlaps';
import { carriedNameCheck, isMessageCarrier, messageCarrierDeclared, type MessageCarrierKind } from './message-carrier-declaration';
import { browserStorageDeclared, storageKeyCheck } from './browser-storage-declaration';

export type NewSystemKind = 'ExternalAPI' | 'Mailbox' | 'SqlDatabase' | 'DocumentDatabase' | 'BrowserStorage' | MessageCarrierKind;

export const NEW_SYSTEM = 'newSystem';

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const ROUTE = /^(GET|POST|PUT|PATCH|DELETE)\s+(\/\S*)$/i;
const STORE_OF: Readonly<Record<'SqlDatabase' | 'DocumentDatabase', 'sql' | 'mongo'>> = { SqlDatabase: 'sql', DocumentDatabase: 'mongo' };
const QUESTIONS_OF: Readonly<Record<NewSystemKind, number>> = { ExternalAPI: 4, SqlDatabase: 3, DocumentDatabase: 3, BrowserStorage: 3, MessageBus: 2, PushChannel: 2, Mailbox: 3 };
const DATABASE_VIEWS: ReadonlySet<NewSystemKind> = new Set(['SqlDatabase', 'DocumentDatabase']);
const NAME_EXAMPLE_OF: Readonly<Record<NewSystemKind, string>> = { ExternalAPI: 'orders', SqlDatabase: 'order', DocumentDatabase: 'order', BrowserStorage: 'shopStorage', MessageBus: 'orderEvents', PushChannel: 'live', Mailbox: 'outbox' };

/** A system declared on the way: the facet's expression, the variable it imports, and what the declaration writes. */
export interface SystemDeclared {
  readonly target: string;
  readonly variable: string;
  readonly kind: NewSystemKind;
  readonly file: string;
  readonly files: readonly FileWritten[];
}

/** What a definition reads in a system declared on the way. */
export interface NewSystemTarget extends DefinitionTarget {
  readonly declaredSystem: SystemDeclared;
}

export function newSystemOption(translate: Translator): WizardOption {
  return { id: NEW_SYSTEM, label: translate('editor.wizard.definition.newSystem.label'), description: translate('editor.wizard.definition.newSystem.description'), tags: [] };
}

/** The noun the recap reads a new system of this kind as: `a new external API`. */
export function newSystemNoun(kind: NewSystemKind, translate: Translator): string {
  return translate(`editor.wizard.definition.newSystem.noun.${kind}`);
}

/** What declaring a system asks with, whatever its kind: where it writes, and its questions drawn as one group. */
export interface Declaring {
  readonly index: number;
  readonly semanticsDir: string;
  readonly display: (file: string) => string;
  readonly ask: (step: AskedStep) => string;
  readonly group: (position: number) => StepGroup;
  readonly text: (position: number, id: string, example: string, told?: Pick<AskedStep, 'recall' | 'whenEmpty' | 'hint'> & { readonly placeholder?: string }) => AskedStep;
  readonly translate: Translator;
}

/**
 * A system the project does not declare yet, asked on the way — its kind, its name, then the call an API answers, the
 * mail a mailbox sends, the table a database view holds or the topic a bus carries: what the fact needs, nothing
 * more —, written as `generate` writes one.
 */
export function systemDeclared(index: number, kinds: readonly NewSystemKind[], project: EditorProject, ask: (step: AskedStep) => string, translate: Translator): SystemDeclared {
  const kind = kinds.length === 1 ? kinds[0]! : (ask(kindStep(index, kinds, translate)) as NewSystemKind);
  const group = (position: number): StepGroup => ({ key: `${NEW_SYSTEM}${index}`, title: translate('editor.wizard.definition.newSystem.heading'), position, count: QUESTIONS_OF[kind] });
  const text: Declaring['text'] = (position, id, example, told = {}) => ({
    kind: 'text',
    id: `${id}${index}`,
    label: translate(`editor.wizard.definition.newSystem.${id}.label` as MessageKey),
    question: translate(`editor.wizard.definition.newSystem.${id}.question` as MessageKey),
    hint: translate(`editor.wizard.definition.newSystem.${id}.hint` as MessageKey),
    example,
    value: '',
    chips: [],
    multiline: false,
    group: group(position),
    ...told,
  });
  const declaring: Declaring = { index, semanticsDir: semanticsDirOf(project), display: (file) => path.relative(project.displayRoot, file), ask, group, text, translate };
  const named = { recall: (told: string) => translate('editor.wizard.definition.newSystem.systemName.recall', { name: told.trim() }), ...(DATABASE_VIEWS.has(kind) ? {} : { hint: translate('editor.wizard.definition.newSystem.systemName.hintPlain') }) };
  const name = ask(text(1, 'systemName', NAME_EXAMPLE_OF[kind], named)).trim();
  if (isMessageCarrier(kind)) return messageCarrierDeclared(kind, name, declaring);
  if (kind === 'BrowserStorage') return browserStorageDeclared(name, declaring);
  if (kind === 'ExternalAPI' || kind === 'Mailbox') return calledSystemDeclared(kind, name, declaring);
  return databaseViewDeclared(kind, name, declaring);
}

/** An external API with the call it answers, or a mailbox with the mail sent — a command the application makes to its provider. */
function calledSystemDeclared(kind: 'ExternalAPI' | 'Mailbox', name: string, { index, semanticsDir, display, ask, group, text, translate }: Declaring): SystemDeclared {
  const sendsMail = kind === 'Mailbox';
  const variable = camelCase(kebabCase(name));
  const file = declarationFile({ kind: 'system', name, family: kind, withBehaviour: false }, semanticsDir);
  const source = (operation?: DeclaredOperation) => systemSource(systemNameOf(name), kind, false, '  ', operation);
  // Whether the operation reads is the last answer: until then its kind reads `…`, not the query a default would write.
  const unread = (operation: DeclaredOperation) => source(operation).replace(`const ${operation.name} = Operation.query(`, `const ${operation.name} = Operation.${UNANSWERED}(`);
  const showing = (code: string) => sketching(ask, () => ({ preview: { title: translate('editor.wizard.preview.system'), file: display(file), code: drafted(code) } }));
  const operationName = showing(source())(text(2, 'operationName', sendsMail ? 'orderConfirmed' : 'readOrderItems', { recall: (told) => translate('editor.wizard.definition.newSystem.operationName.recall', { name: told.trim() }) })).trim();
  const route = showing(unread({ name: operationName, method: UNANSWERED, path: UNANSWERED, reads: !sendsMail }))(text(3, 'route', sendsMail ? 'POST /mailer/v1/messages' : 'GET /orders/:orderId/items', { recall: (told) => translate('editor.wizard.definition.newSystem.route.recall', { route: told.trim() }) })).trim();
  const [, method = 'GET', routePath = '/'] = ROUTE.exec(route) ?? [];
  const routed = { name: operationName, method: method.toUpperCase(), path: routePath };
  const reads = !sendsMail && showing(unread({ ...routed, reads: true }))(readsStep(index, group(4), translate)) === 'query';
  return {
    target: `${variable}.${operationName}`,
    variable,
    kind,
    file,
    files: [{ uri: uriOf(file), after: source({ ...routed, reads }), why: translate('editor.wizard.files.system', { noun: translate(`editor.wizard.definition.newSystem.kindNoun.${kind}`), variable }) }],
  };
}

/** A SQL database holds tables, a document one collections: the question names what the author will find in it. */
function entriesWording(kind: 'SqlDatabase' | 'DocumentDatabase', translate: Translator): Pick<AskedStep, 'label' | 'question' | 'hint' | 'recall'> {
  if (kind === 'SqlDatabase') {
    return {
      label: translate('editor.wizard.definition.newSystem.table.label'),
      question: translate('editor.wizard.definition.newSystem.table.question'),
      hint: translate('editor.wizard.definition.newSystem.table.hint'),
      recall: (told) => translate('editor.wizard.definition.newSystem.table.recall', { table: told.trim() }),
    };
  }
  return {
    label: translate('editor.wizard.definition.newSystem.collection.label'),
    question: translate('editor.wizard.definition.newSystem.collection.question'),
    hint: translate('editor.wizard.definition.newSystem.collection.hint'),
    recall: (told) => translate('editor.wizard.definition.newSystem.collection.recall', { collection: told.trim() }),
  };
}

function databaseViewDeclared(kind: 'SqlDatabase' | 'DocumentDatabase', name: string, { semanticsDir, display, ask, text, translate }: Declaring): SystemDeclared {
  const store = STORE_OF[kind];
  const view = kebabCase(name);
  const variable = databaseViewVariable(view);
  const file = declarationFile({ kind: 'view', view, store }, semanticsDir);
  const showing = (table?: string, key?: string) => sketching(ask, () => ({ preview: { title: translate('editor.wizard.preview.system'), file: display(file), code: databaseViewSource(view, table, '  ', store, undefined, key) } }));
  const table = showing()({ ...text(2, 'table', kind === 'SqlDatabase' ? 'order' : 'products'), ...entriesWording(kind, translate) }).trim();
  const key = showing(table)(
    text(3, 'key', 'id', {
      placeholder: translate('editor.wizard.definition.newSystem.key.none'),
      recall: (told) => translate('editor.wizard.definition.newSystem.key.recall', { key: told.trim() }),
      whenEmpty: translate('editor.wizard.definition.newSystem.key.noKey'),
    }),
  ).trim();
  return {
    target: `${variable}.${STORE_SHAPES[store].entries}.${tableParts(table, store).key}`,
    variable,
    kind,
    file,
    files: [{ uri: uriOf(file), after: databaseViewSource(view, table, '  ', store, undefined, key === '' ? undefined : key), why: translate('editor.wizard.files.system', { noun: translate(`editor.wizard.definition.newSystem.kindNoun.${kind}`), variable }) }],
  };
}

/** What is typed while declaring: a name free in the project, a call the code can name, a route with its method. */
export function systemDeclaredCheck(project: EditorProject, step: string, value: string, answers: WizardAnswers, translate: Translator): { ok: boolean; message?: string } | undefined {
  const typed = value.trim();
  if (/^systemName\d+$/.test(step)) return systemNameCheck(project, step, typed, answers, translate);
  if (/^(operationName|table)\d+$/.test(step)) return IDENTIFIER.test(typed) ? { ok: true } : { ok: false, message: translate('editor.wizard.definition.newSystem.operationName.invalid') };
  if (/^route\d+$/.test(step)) return routeCheck(project, step, typed, answers, translate);
  if (/^key\d+$/.test(step)) return keyCheck(step, typed, answers, translate);
  return carriedNameCheck(step, typed, translate) ?? storageKeyCheck(step, typed, translate);
}

/**
 * A route with its method, that no API of the project answers on the mock server the new one shares: the run refuses
 * two APIs one call could reach, its mock and its coverage going to either.
 */
function routeCheck(project: EditorProject, step: string, typed: string, answers: WizardAnswers, translate: Translator): { ok: boolean; message?: string } {
  const [, method, routePath] = ROUTE.exec(typed) ?? [];
  if (method === undefined || routePath === undefined) return { ok: false, message: translate('editor.wizard.definition.newSystem.route.invalid') };
  const taken = routeTakenFor(project, step.slice('route'.length), { method, path: routePath }, answers);
  if (taken === undefined) return { ok: true };
  const operation = `${taken.variable ?? taken.system}.${taken.operation}`;
  return { ok: false, message: translate('editor.wizard.definition.newSystem.route.taken', { operation, route: `${taken.method.toUpperCase()} ${taken.path}` }) };
}

// The assistant writes a new API without a backend: the run mocks it under its name, at the address mounted for that name.
function routeTakenFor(project: EditorProject, index: string, route: { readonly method: string; readonly path: string }, answers: WizardAnswers): DeclaredRoute | undefined {
  const declared = routeOnTheWay(project, answerOf(answers, `systemName${index}`), answerOf(answers, `operationName${index}`), route);
  const declaredBefore = answers.flatMap(([asked, typed]) => {
    const before = /^route(\d+)$/.exec(asked)?.[1];
    const told = ROUTE.exec(typed.trim());
    if (before === undefined || before === index || told === null) return [];
    return [routeOnTheWay(project, answerOf(answers, `systemName${before}`), answerOf(answers, `operationName${before}`), { method: told[1]!, path: told[2]! })];
  });
  return routeOverlaps([...project.routes, ...declaredBefore, declared]).find(({ routes }) => routes.includes(declared))?.routes.find((other) => other !== declared);
}

function routeOnTheWay(project: EditorProject, name: string, operation: string, route: { readonly method: string; readonly path: string }): DeclaredRoute {
  const backend = systemNameOf(name);
  return { system: backend, backend, operation, variable: camelCase(backend), ...route, distinguishedByBody: false, address: project.mockAddressOf(backend) };
}

function answerOf(answers: WizardAnswers, step: string): string {
  return answers.find(([asked]) => asked === step)?.[1].trim() ?? '';
}

/** A table whose change of row the effect checks needs its key: without one, the library cannot follow a row. */
function keyCheck(step: string, typed: string, answers: WizardAnswers, translate: Translator): { ok: boolean; message?: string } {
  const index = step.slice('key'.length);
  const operation = answers.find(([asked]) => asked === `operation${index === '1' ? '' : index}`)?.[1];
  return typed === '' && operation === 'updatedIn' ? { ok: false, message: translate('editor.wizard.definition.newSystem.key.neededForChange') } : { ok: true };
}

/** Free in the project, among the systems this definition already declares, and in the folder its file goes to. */
function systemNameCheck(project: EditorProject, step: string, typed: string, answers: WizardAnswers, translate: Translator): { ok: boolean; message?: string } {
  if (!IDENTIFIER.test(typed)) return { ok: false, message: translate('editor.wizard.definition.newSystem.systemName.invalid') };
  const written = variablesWrittenFor(typed);
  const declaredBefore = answers.some(([asked, name]) => asked !== step && /^systemName\d+$/.test(asked) && variablesWrittenFor(name.trim()).some((variable) => written.includes(variable)));
  if (declaredBefore || project.systems.some((system) => written.includes(system.variable))) return { ok: false, message: translate('editor.wizard.definition.newSystem.systemName.taken', { name: typed }) };
  const systemsDir = path.join(semanticsDirOf(project), 'systems');
  const there = [`${kebabCase(typed)}.ts`, `${kebabCase(typed)}.db.ts`].map((file) => path.join(systemsDir, file)).find((file) => fs.existsSync(file));
  return there === undefined ? { ok: true } : { ok: false, message: translate('editor.wizard.definition.newSystem.systemName.fileThere', { file: path.relative(project.displayRoot, there) }) };
}

// The kind is not known where a name is checked: a name is free when neither the variable of a system nor that of a database view is taken.
function variablesWrittenFor(name: string): string[] {
  const written = kebabCase(name);
  return [camelCase(written), databaseViewVariable(written)];
}

/** The `semantics/` folder: where `initSemantics` is called, `semantics/` under the suite otherwise. */
export function semanticsDirOf(project: EditorProject): string {
  const initFile = project.infra?.initFile;
  return initFile === undefined ? path.join(project.root, 'semantics') : path.dirname(initFile);
}

function kindStep(index: number, kinds: readonly NewSystemKind[], translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: `systemKind${index}`,
    label: translate('editor.wizard.definition.newSystem.kind.label'),
    question: translate('editor.wizard.definition.newSystem.kind.question'),
    sections: [{ options: kinds.map((kind) => ({ id: kind, label: translate(`editor.systemKind.${kind}`), description: translate(`editor.wizard.definition.newSystem.kind.${kind}`), intention: 'system' as const, tags: [] })) }],
    pinned: [],
    filters: [],
    recall: (_told, answer) => translate('editor.wizard.definition.newSystem.kind.recall', { noun: newSystemNoun(answer as NewSystemKind, translate) }),
  };
}

function readsStep(index: number, group: StepGroup, translate: Translator): AskedStep {
  return {
    kind: 'choice',
    id: `reads${index}`,
    label: translate('editor.wizard.definition.newSystem.reads.label'),
    question: translate('editor.wizard.definition.newSystem.reads.question'),
    hint: translate('editor.wizard.definition.newSystem.reads.hint'),
    sections: [
      {
        options: [
          { id: 'query', label: translate('editor.wizard.definition.newSystem.reads.query'), description: 'Operation.query', tags: [] },
          { id: 'command', label: translate('editor.wizard.definition.newSystem.reads.command'), description: 'Operation.command', tags: [] },
        ],
      },
    ],
    pinned: [],
    filters: [],
    group,
    recall: (_told, answer) => translate(answer === 'query' ? 'editor.wizard.definition.newSystem.reads.query' : 'editor.wizard.definition.newSystem.reads.command'),
  };
}
