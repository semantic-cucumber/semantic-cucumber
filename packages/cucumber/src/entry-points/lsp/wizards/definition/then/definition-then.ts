import type { MessageKey, Translator } from '../../../../../i18n';
import type { SystemSite } from '../../../../../analysis/declarations/system-sites';
import type { AbsenceBudget, DefinitionSpec, DefinitionTarget, FactCheck, ImportNeed, RefusalForm, ThenCheck, ThenOperation, ThenSpec } from '../../../../../authoring/templates/definition-source';
import { specifierFrom } from '../../../../../authoring/source/registration';
import { appearingTargetAsked, screenTargetAsked, type KeptOffer, type ScreenTarget } from '../screen-target';
import { screenDeclarationsWritten } from '../../element-declaration';
import { openToAnyActor, phrasePattern, type InferredPhrase } from '../../../../../authoring/planning/phrase-inference';
import { LIBRARY, type DefinitionContext, type Shaped } from '../definition-context';
import { observedCallShaped } from '../definition-observed-call';
import { observedRowShaped } from './definition-observed-row';
import { resultShaped } from './definition-result';
import { thenOperationStep } from '../definition-operations';
import { isScreenWording, joined, noticeAsked, occurrenceWords, type Noticed } from './then-notice';
import { absenceSubjectOf, budgetAsked, goneWithinAsked } from './absence-budget';
import { appearingAsked, contentAsked } from './message-check';
import { systemImports, systemStep, targetAsked, targetsOf, touchingSystem, type WholeSystem } from '../definition-systems';
import { MESSAGE_CARRIER_KINDS } from '../systems/message-carrier-declaration';
import { NEW_SYSTEM, newSystemNoun, newSystemOption, systemDeclared, type NewSystemKind, type NewSystemTarget, type SystemDeclared } from '../systems/system-declaration';
import type { EditorProject } from '../../../workspace/editor-project';
import { sketching, type AskedStep, type Sketch } from '../../wizard-walk';
import { stepPhrase } from '../step-phrase';

type Family = 'stored' | 'call' | 'message' | 'shown' | 'state';

const FAMILY_OF_CHECK: Readonly<Record<FactCheck, Family>> = {
  createdIn: 'stored',
  updatedIn: 'stored',
  removedFrom: 'stored',
  changedIn: 'state',
  requested: 'call',
  sent: 'message',
  appears: 'shown',
  disappears: 'shown',
  shown: 'state',
  holdsIn: 'state',
};

/** The kinds of system a verb reads (lib 105); an observable written by hand without a family is offered under each. */
const KINDS_OF_CHECK: Partial<Readonly<Record<FactCheck, readonly string[]>>> = {
  createdIn: ['SqlDatabase', 'DocumentDatabase', 'Cache', 'Observable'],
  updatedIn: ['SqlDatabase', 'DocumentDatabase', 'Cache', 'Observable'],
  removedFrom: ['SqlDatabase', 'DocumentDatabase', 'Cache', 'Observable'],
  requested: ['ExternalAPI', 'Observable'],
  sent: ['Mailbox', 'MessageBus', 'PushChannel', 'Observable'],
};

const PRESENT = 'present';
const ABSENT = 'absent';
const MORE = 'more';
const REFUSAL_FORMS: readonly RefusalForm[] = ['hides', 'disables', 'notifiedBy'];
const NEGATIVE = /\b(never|no|not|nothing|none)\b/i;

/** What a Then checks: the answer the actor got, or a fact, seen in one system or more — one check each, never two on a system. */
export function thenShaped(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, sketchOf: (spec: DefinitionSpec) => Sketch, translate: Translator): Shaped {
  if (context.observedCall !== undefined) return observedCallShaped(ask, project, context, context.observedCall, translate);
  if (context.observedRow !== undefined) return observedRowShaped(ask, project, context, context.observedRow, translate);
  const phrase = stepPhrase(project, context);
  const base = phraseOf(phrase);
  const noticed = noticedAsked(ask, project, context, 1, translate);
  const operation = noticed.operation;
  // What the actor got back follows the actor of the When, which any actor may be.
  if (operation === 'Result') return resultShaped(ask, project, context, phraseOf(openToAnyActor(phrase)), translate);
  if (operation === 'AccessDenied') return accessDeniedShaped(ask, project, phraseOf(openToAnyActor(phrase)), translate);
  const first = factCheck(ask, project, context, noticed, 1, [], translate);
  const checks: ThenCheck[] = [];
  const specOf = (): ThenSpec => ({
    ...base,
    operation: first.operation,
    target: first.target,
    ...(first.absent === true ? { absent: true } : {}),
    ...(first.budget === undefined ? {} : { budget: first.budget }),
    ...(first.duration === undefined ? {} : { duration: first.duration }),
    ...(first.callback === undefined ? {} : { callback: first.callback }),
    ...(first.heldIn === undefined ? {} : { heldIn: first.heldIn }),
    ...(checks.length === 0 ? {} : { alsoChecks: [...checks] }),
  });
  const askSketched = sketching(ask, () => sketchOf(specOf()));
  const checked = (): ThenCheck[] => [{ operation: first.operation, target: first.target }, ...checks];
  for (let index = 1; anyEffectLeft(project, checked()); index += 1) {
    if (askSketched(moreStep(index, checked(), translate)) !== MORE) break;
    checks.push(factCheck(askSketched, project, context, noticedAsked(askSketched, project, context, index + 1, translate), index + 1, checked(), translate));
  }
  const spec = specOf();
  const systems = systemsOf(project, spec);
  const targets = [first.target, ...checks.map((check) => check.target)];
  const declared = systemsDeclared(targets);
  return {
    spec,
    ...screenDeclared(project, targets, translate),
    ...(declared.length === 0 ? {} : { declaresSystems: declared }),
    ...(systems[0] === undefined ? {} : { relation: touchingSystem(project, systems[0], translate) }),
    imports: (file, source) => [
      { name: 'Then', specifier: LIBRARY },
      ...combinatorImports(spec),
      ...systemImports(systems, file, source),
      ...declared.map((system) => ({ name: system.variable, specifier: specifierFrom(file, system.file, source) })),
      ...pageImports(targets, file, source),
    ],
  };
}

function phraseOf(phrase: InferredPhrase): Pick<ThenSpec, 'keyword' | 'pattern' | 'slots'> {
  return { keyword: 'Then', pattern: phrasePattern(phrase), slots: phrase.slots };
}

/** On a front, what the user notices, the check following from it; elsewhere, or for who asks, the check by its name. */
function noticedAsked(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, index: number, translate: Translator): Noticed {
  const namesAnActor = stepPhrase(project, context).slots.some((slot) => slot.type === 'actor');
  const serves = (candidate: string) => canServe(project, candidate, namesAnActor);
  const front = project.infra?.shape === 'front';
  const noticed = front ? noticeAsked(ask, project, context.stepText, serves, index, translate) : undefined;
  if (noticed !== undefined) return noticed;
  const named = front ? `check${index === 1 ? '' : index}` : undefined;
  return { operation: ask(thenOperationStep(project, context.stepText, serves, index, translate, named)) as ThenOperation };
}

/** How the screen refused the actor, then the page or the element it hid, disabled or notified it by: nothing left to write. */
function accessDeniedShaped(ask: (step: AskedStep) => string, project: EditorProject, base: Pick<ThenSpec, 'keyword' | 'pattern' | 'slots'>, translate: Translator): Shaped {
  const form = ask({
    kind: 'choice',
    id: 'refusal',
    label: translate('editor.wizard.definition.refusal.label'),
    question: translate('editor.wizard.definition.refusal.question'),
    sections: [{ options: REFUSAL_FORMS.map((candidate) => ({ id: candidate, label: translate(`editor.wizard.definition.refusal.${candidate}`), tags: [] })) }],
    pinned: [],
    filters: [],
    recall: (_told, answer) => translate(`editor.wizard.definition.refusal.${answer as RefusalForm}`),
  }) as RefusalForm;
  const target = screenTargetAsked(ask, project, form, 1, translate);
  return {
    spec: { ...base, operation: 'AccessDenied', refusal: { form, target: target.expression } },
    ...screenDeclared(project, [target], translate),
    imports: (file, source) => [{ name: 'Then', specifier: LIBRARY }, ...pageImports([target], file, source)],
  };
}

function screenDeclared(project: EditorProject, targets: readonly DefinitionTarget[], translate: Translator): Pick<Shaped, 'declaresScreen'> {
  const declared = targets.flatMap((target) => (target as Partial<ScreenTarget>).declares ?? []);
  return declared.length === 0 ? {} : { declaresScreen: screenDeclarationsWritten(project, declared, translate) };
}

function pageImports(targets: readonly DefinitionTarget[], file: string, source: string): ImportNeed[] {
  const pages = targets.flatMap((target) => ('page' in target ? [(target as ScreenTarget).page] : []));
  return [...new Map(pages.map((page) => [page.name, page])).values()].map((page) => ({ name: page.name, specifier: 'library' in page ? LIBRARY : specifierFrom(file, page.file, source) }));
}

/**
 * A verb is offered when the project declares something it reads, or can declare it on the way; nothing read at all,
 * every verb. The answer got back is offered where the phrase names who got it: the library reads a phrase that names
 * no actor too, but that form is for a Gherkin already written, and the assistant writes the one a reader follows.
 */
function canServe(project: EditorProject, operation: string, namesAnActor: boolean): boolean {
  if (operation === 'Result') return namesAnActor;
  if (operation === 'AccessDenied') return project.infra?.shape === 'front';
  if (project.systems.length === 0 && project.infra?.shape === undefined) return true;
  if (operation === 'holdsIn') return true;
  if (operation === 'appears' || operation === 'disappears' || operation === 'shown') return project.infra?.shape === 'front' || project.systems.some((system) => system.kind === 'Observable' && serves(system, 'appears'));
  // What it reads can be declared on the way, as a Given does.
  return declarableKinds(project, operation as FactCheck).length > 0 || project.systems.some((system) => serves(system, operation as FactCheck));
}

/** A system serves a verb by the family it declares, else by its kind; `.holdsIn` reads any system. */
function serves(system: SystemSite, operation: FactCheck): boolean {
  if (operation === 'holdsIn') return true;
  if (system.family !== undefined) return FAMILY_OF_CHECK[operation] === system.family;
  const kinds = KINDS_OF_CHECK[operation];
  return kinds === undefined || kinds.includes(system.kind);
}

/** One effect of the fact: a verb on a target no check of the same verb reads yet — the lib refuses one effect checked twice. */
function factCheck(ask: (step: AskedStep) => string, project: EditorProject, context: DefinitionContext, noticed: Noticed, index: number, checked: readonly ThenCheck[], translate: Translator): ThenCheck {
  const operation = noticed.operation as FactCheck;
  const onScreen = (operation === 'appears' || operation === 'disappears' || operation === 'shown' || operation === 'holdsIn') && project.infra?.shape === 'front' && noticed.reading !== 'system';
  const absent = absentAsked(ask, context, operation, index, noticed, translate);
  // Where comes before how long: the recap reads as one sentence, what is noticed, where, then for how long.
  const budget = (reading = noticed.reading) => (absent ? budgetAsked(ask, index === 1 ? '' : String(index), absenceSubjectOf(operation, reading, onScreen), translate) : {});
  const absence = absent ? { absent: true as const } : {};
  if (onScreen && noticed.reading === 'message') {
    const { message, ...appearing } = appearingCheck(ask, project, absent, index, translate);
    return { ...absence, ...appearing, ...budget(message ? 'message' : 'page') };
  }
  const taken = (expression: string) => checked.some((check) => check.operation === operation && check.target.expression === expression);
  if (onScreen) {
    const kept = operation === 'holdsIn' && noticed.reading === undefined ? keptOffer(ask, project, taken, index, translate) : undefined;
    const screen = screenCheck(ask, project, operation, noticed, absent, index, translate, kept);
    // What holds on a page is what it shows: only the browser itself, and what the front keeps, are read by `.holdsIn`.
    const target = screen.target as ScreenTarget;
    const read = operation === 'holdsIn' && !('library' in target.page) && target.kept !== true ? 'shown' : target.kept === true && !absent ? keptCheckAsked(ask, context.stepText, index, translate) : operation;
    return { operation: read, ...absence, ...presenceWaited(project, read, undefined, absent), ...screen, ...budget(), ...heldInOf(project, read, target) };
  }
  const unfit = (expression: string) => taken(expression) || (operation === 'updatedIn' && rowsCannotChange(project, expression));
  const target = systemTargetAsked(ask, project, operation, unfit, index, translate);
  const kind = kindOfTarget(project, target);
  const read = operation === 'holdsIn' && !absent && kind !== undefined && KEPT_BY_A_FRONT.includes(kind) ? keptCheckAsked(ask, context.stepText, index, translate) : operation;
  return { operation: read, target, ...absence, ...presenceWaited(project, read, kind, absent), ...budget(), ...heldInOf(project, read, target) };
}

/** What a `.holdsIn` reads, which tells what its callbacks receive: the browser and what it keeps are read by the library, a system by the step. */
function heldInOf(project: EditorProject, operation: FactCheck, target: DefinitionTarget): Pick<ThenCheck, 'heldIn'> {
  if (operation !== 'holdsIn') return {};
  if ('page' in target && 'library' in (target as ScreenTarget).page) return { heldIn: 'rows' };
  const kind = kindOfTarget(project, target);
  if (kind === undefined || !KEPT_BY_A_FRONT.includes(kind)) return { heldIn: 'system' };
  return { heldIn: PARTS_OF_CARRIER[kind] === 'keys' ? 'key' : 'rows' };
}

const WRITTEN_BY_THE_ACTION = 'byTheAction';
const READ_AS_IT_STANDS = 'asItStands';

/**
 * What the browser keeps is there whoever wrote it, a Given as well as the action: `.holdsIn` reads it as it stands and
 * proves no write, `.changedIn` proves the action wrote it. The step's words suggest which it means.
 */
function keptCheckAsked(ask: (step: AskedStep) => string, stepText: string, index: number, translate: Translator): FactCheck {
  const suggested = /\b(still|remains?|stays?)\b/i.test(stepText) ? READ_AS_IT_STANDS : WRITTEN_BY_THE_ACTION;
  const option = (id: string, written: string) => ({
    id,
    label: translate(`editor.wizard.definition.written.${id}` as MessageKey),
    description: translate(`editor.wizard.definition.written.${id}.description` as MessageKey),
    detail: written,
    tags: [],
    ...(id === suggested ? { suggested: true as const } : {}),
  });
  const answer = ask({
    kind: 'choice',
    id: `written${index === 1 ? '' : index}`,
    label: translate('editor.wizard.definition.written.label'),
    question: translate('editor.wizard.definition.written.question'),
    sections: [{ options: [option(WRITTEN_BY_THE_ACTION, 'Then.Fact(…).changedIn'), option(READ_AS_IT_STANDS, 'Then.Fact(…).holdsIn')] }],
    pinned: [],
    filters: [],
    recall: (told) => told,
  });
  return answer === WRITTEN_BY_THE_ACTION ? 'changedIn' : 'holdsIn';
}

// A front renders, calls and stores after the gesture, and a bus, a channel or a mail provider delivers after the
// answer: read once at the end of the When, a presence there fails though the effect comes. The delays are those the
// documentation writes: 5s on a front, 10s for a topic, 15s for a mail.
const FRONT_WAIT = '5s';
const DELIVERY_WAIT = '10s';
const MAIL_WAIT = '15s';
const WAITED_ON_A_FRONT: ReadonlySet<FactCheck> = new Set(['shown', 'appears', 'holdsIn', 'changedIn', 'requested', 'sent']);

/** How long a presence is read again until it is there, where it comes after the When; elsewhere, read once. */
function presenceWaited(project: EditorProject, operation: FactCheck, kind: string | undefined, absent: boolean): Pick<ThenCheck, 'budget' | 'duration'> {
  if (absent) return {};
  if (project.infra?.shape === 'front') return WAITED_ON_A_FRONT.has(operation) ? { budget: 'within', duration: FRONT_WAIT } : {};
  if (operation !== 'sent') return {};
  return { budget: 'within', duration: kind === 'Mailbox' ? MAIL_WAIT : DELIVERY_WAIT };
}

/** The kind of the system a check reads: the one declared on the way, or the project's. */
function kindOfTarget(project: EditorProject, target: DefinitionTarget): string | undefined {
  const declared = (target as Partial<NewSystemTarget>).declaredSystem?.kind;
  return declared ?? project.systems.find((system) => system.variable === target.expression.split('.')[0])?.kind;
}

/** A table or a collection known to be declared without a key: the library cannot follow one of its rows, created or removed only. */
function rowsCannotChange(project: EditorProject, expression: string): boolean {
  const [variable, ...rest] = expression.split('.');
  const part = rest.join('.');
  const system = project.systems.find((candidate) => candidate.variable === variable);
  return system !== undefined && (system.keylessParts ?? []).includes(part);
}

type DeclarableKinds = Partial<Readonly<Record<Family, readonly NewSystemKind[]>>>;

const DECLARABLE: DeclarableKinds = { stored: ['SqlDatabase', 'DocumentDatabase'], call: ['ExternalAPI'], message: ['Mailbox', ...MESSAGE_CARRIER_KINDS] };
// A front is wired with the APIs it calls and the channel pushed to it, nothing else.
const DECLARABLE_ON_A_FRONT: DeclarableKinds = { call: ['ExternalAPI'], message: ['PushChannel'] };

// What a front keeps is read in the browser: by `.holdsIn` on a key or a store, a storage declared on the way.
const KEPT_BY_A_FRONT: readonly string[] = ['BrowserStorage', 'BrowserDatabase'];
const STATE_DECLARABLE_ON_A_FRONT: readonly NewSystemKind[] = ['BrowserStorage'];

// A state a back reads by `.holdsIn` is kept in a store: the databases are what it declares on the way.
const STATE_DECLARABLE_ON_A_BACK = DECLARABLE.stored!;

/** The kinds of system the assistant declares on the way, by what the verb reads. */
function declarableKinds(project: EditorProject, operation: FactCheck): readonly NewSystemKind[] {
  const front = project.infra?.shape === 'front';
  if (operation === 'holdsIn') return front ? STATE_DECLARABLE_ON_A_FRONT : STATE_DECLARABLE_ON_A_BACK;
  return (front ? DECLARABLE_ON_A_FRONT : DECLARABLE)[FAMILY_OF_CHECK[operation]] ?? [];
}

function systemTargetAsked(ask: (step: AskedStep) => string, project: EditorProject, operation: FactCheck, taken: (expression: string) => boolean, index: number, translate: Translator): DefinitionTarget {
  const kinds = declarableKinds(project, operation);
  const step = systemStep(project, 'outcome', (candidate) => serves(candidate, operation) && readsWhatItKeeps(project, candidate, operation) && (namesItsPart(operation, candidate) || freeTargetsOf(project, candidate, operation, taken).length > 0), index, translate);
  const chosen = ask(kinds.length === 0 ? step : declaringToo(step, kinds, translate));
  if (chosen === NEW_SYSTEM) return newSystemTarget(systemDeclared(index, kinds, project, ask, translate));
  const system = project.systems.find((candidate) => candidate.variable === chosen)!;
  if (namesItsPart(operation, system) && freeTargetsOf(project, system, operation, taken).length === 0) return partNamed(ask, system, index, translate);
  return targetAsked(ask, project, system, { whole: wholeSystem(operation, system), stubsOperations: false, taken }, index, translate);
}

/** What the front keeps, offered to a state asked by its name beside the pages: a key or a store, imported as a page is. */
function keptOffer(ask: (step: AskedStep) => string, project: EditorProject, taken: (expression: string) => boolean, index: number, translate: Translator): KeptOffer {
  const kept = project.systems.filter((system) => KEPT_BY_A_FRONT.includes(system.kind)).sort((left, right) => left.variable.localeCompare(right.variable));
  return {
    options: kept.map((system) => ({ id: system.variable, label: system.variable, description: translate(`editor.systemKind.${system.kind}` as MessageKey), tags: [] })),
    targetOf: (variable) => {
      const system = kept.find((candidate) => candidate.variable === variable)!;
      const target = namesItsPart('holdsIn', system) && freeTargetsOf(project, system, 'holdsIn', taken).length === 0 ? partNamed(ask, system, index, translate) : targetAsked(ask, project, system, { whole: wholeSystem('holdsIn', system), stubsOperations: false, taken }, index, translate);
      return { ...target, page: { name: system.variable, file: system.file }, kept: true };
    },
  };
}

/** On a front, a state outside the screen is what the browser keeps: its storages and its databases only. */
function readsWhatItKeeps(project: EditorProject, system: SystemSite, operation: FactCheck): boolean {
  return operation !== 'holdsIn' || project.infra?.shape !== 'front' || KEPT_BY_A_FRONT.includes(system.kind);
}

function declaringToo(step: AskedStep & { readonly kind: 'choice' }, kinds: readonly NewSystemKind[], translate: Translator): AskedStep {
  const recallOfSystem = step.recall;
  return {
    ...step,
    pinned: [newSystemOption(translate)],
    // Several kinds: the kind asked next tells it better.
    recall: (told, answer) => (answer !== NEW_SYSTEM ? (recallOfSystem?.(told, answer) ?? '') : kinds.length === 1 ? translate('editor.wizard.definition.system.recall', { system: newSystemNoun(kinds[0]!, translate) }) : ''),
  };
}

function newSystemTarget(declared: SystemDeclared): NewSystemTarget {
  return { expression: declared.target, parameter: declared.target.split('.').at(-1)!, isOperation: false, declaredSystem: declared };
}

function systemsDeclared(targets: readonly DefinitionTarget[]): SystemDeclared[] {
  return targets.flatMap((target) => (target as Partial<NewSystemTarget>).declaredSystem ?? []);
}

const PARTS_OF_CARRIER: Readonly<Record<string, 'topics' | 'messages' | 'keys' | 'stores' | undefined>> = { MessageBus: 'topics', PushChannel: 'messages', BrowserStorage: 'keys', BrowserDatabase: 'stores' };

// A table change is read in a table, a message in a topic of its bus or among those of its channel, what the browser
// keeps in one of its keys or stores: the lib refuses the whole system.
function wholeSystem(operation: FactCheck, system: SystemSite): WholeSystem {
  const family = FAMILY_OF_CHECK[operation];
  if ((family === 'message' || KEPT_BY_A_FRONT.includes(system.kind)) && PARTS_OF_CARRIER[system.kind] !== undefined) return 'never';
  return family === 'stored' ? 'withoutParts' : 'allowed';
}

/** A carrier whose declaration names its parts where the analysis cannot read them: the author names the one checked. */
function namesItsPart(operation: FactCheck, system: SystemSite): boolean {
  return wholeSystem(operation, system) === 'never' && (system.parts ?? []).length === 0;
}

function partNamed(ask: (step: AskedStep) => string, system: SystemSite, index: number, translate: Translator): DefinitionTarget {
  const container = PARTS_OF_CARRIER[system.kind]!;
  const typed = ask({
    kind: 'text',
    id: `${PART_NAME}${index === 1 ? '' : index}`,
    label: translate(`editor.wizard.definition.partName.label.${container}`),
    question: translate(`editor.wizard.definition.partName.question.${container}`, { system: system.variable }),
    hint: translate('editor.wizard.definition.partName.hint'),
    example: 'placed',
    value: '',
    chips: [],
    multiline: false,
    recall: (told) => translate('editor.wizard.definition.part.recall', { part: told.trim() }),
  }).trim();
  return { expression: `${system.variable}.${container}.${typed}`, parameter: typed, isOperation: false };
}

const PART_NAME = 'partName';

export function partNamedCheck(step: string, value: string, translate: Translator): { ok: boolean; message?: string } | undefined {
  if (!new RegExp(`^${PART_NAME}\\d*$`).test(step)) return undefined;
  return /^[A-Za-z_$][\w$]*$/.test(value.trim()) ? { ok: true } : { ok: false, message: translate('editor.wizard.definition.partName.invalid') };
}

function freeTargetsOf(project: EditorProject, system: SystemSite, operation: FactCheck, taken: (expression: string) => boolean): string[] {
  return targetsOf(project, system, wholeSystem(operation, system)).filter((expression) => !taken(expression));
}

/** Some verb still reads, in some system, a target no check of that verb reads. */
function anyEffectLeft(project: EditorProject, checked: readonly ThenCheck[]): boolean {
  return (Object.keys(FAMILY_OF_CHECK) as FactCheck[]).some((operation) =>
    project.systems.some((system) => serves(system, operation) && (namesItsPart(operation, system) || freeTargetsOf(project, system, operation, (expression) => checked.some((check) => check.operation === operation && check.target.expression === expression)).length > 0)),
  );
}

/** What appears, a message or another element, then whether what it shows is checked too, and, shown, how long it may take. */
function appearingCheck(ask: (step: AskedStep) => string, project: EditorProject, absent: boolean, index: number, translate: Translator): Pick<ThenCheck, 'operation' | 'target' | 'callback' | 'budget' | 'duration'> & { readonly message: boolean } {
  const suffix = index === 1 ? '' : String(index);
  const { target, message } = appearingTargetAsked(ask, project, index, translate);
  const content = contentAsked(ask, suffix, absent, message, translate);
  return { operation: 'appears', target, message, ...content, ...(absent ? {} : appearingAsked(ask, suffix, translate)) };
}

/**
 * What a check reads on the screen: what went away and how long it may take, what stayed, whose margin is the absence's,
 * or a page's element.
 */
function screenCheck(ask: (step: AskedStep) => string, project: EditorProject, operation: FactCheck, noticed: Noticed, absent: boolean, index: number, translate: Translator, kept?: KeptOffer): Pick<ThenCheck, 'target' | 'budget' | 'duration' | 'callback'> {
  if (noticed.reading !== 'gone') return { target: screenTargetAsked(ask, project, operation === 'appears' ? 'appears' : 'shown', index, translate, noticed.reading === 'browser' || noticed.reading === 'page' ? noticed.reading : undefined, kept) };
  const target = screenTargetAsked(ask, project, 'gone', index, translate);
  if (absent) return { target, callback: false };
  return { target, budget: 'within', duration: goneWithinAsked(ask, index === 1 ? '' : String(index), translate), callback: false };
}

/** Whether it happened — or, for a state, `.shown` or `.holdsIn`, whether it is there. */
function absentAsked(ask: (step: AskedStep) => string, context: DefinitionContext, operation: FactCheck, index: number, noticed: Noticed, translate: Translator): boolean {
  const suffix = index === 1 ? '' : String(index);
  const holds = operation === 'holdsIn' || operation === 'shown';
  const words = noticed.wording === undefined ? undefined : occurrenceWords(noticed.wording, translate);
  const present = { id: PRESENT, label: words?.happened ?? translate(holds ? 'editor.wizard.definition.occurrence.there' : 'editor.wizard.definition.occurrence.happened'), tags: [] };
  const absent = { id: ABSENT, label: words?.notHappened ?? translate(holds ? 'editor.wizard.definition.occurrence.notThere' : 'editor.wizard.definition.occurrence.notHappened'), ...(words?.notHappenedExample === undefined ? {} : { description: words.notHappenedExample }), tags: [] };
  const onScreen = isScreenWording(noticed.wording);
  if (noticed.absent !== undefined) return noticed.absent;
  return ask({
    kind: 'choice',
    id: `occurrence${suffix}`,
    label: translate('editor.wizard.definition.occurrence.label'),
    question: translate(holds ? 'editor.wizard.definition.occurrence.questionThere' : 'editor.wizard.definition.occurrence.question'),
    sections: [{ options: denies(context.stepText, noticed) ? [absent, present] : [present, absent] }],
    pinned: [],
    filters: [],
    // On the screen the answer is the sentence itself, where it is read coming next.
    recall: (told, answer) => (onScreen ? joined(`${told}…`, index, translate) : answer === ABSENT ? `${told}…` : told),
  }) === ABSENT;
}

// « No longer » denies nothing of what went away: it says that it went.
function denies(stepText: string, noticed: Noticed): boolean {
  return NEGATIVE.test(stepText) && !(noticed.reading === 'gone' && /\bno longer\b/i.test(stepText));
}

function moreStep(index: number, checked: readonly ThenCheck[], translate: Translator): AskedStep {
  const checks = checked.map((check) => `.${check.operation}(${check.target.expression})`).join(', ');
  return {
    kind: 'choice',
    id: `more${index}`,
    label: translate('editor.wizard.definition.more.label'),
    question: translate('editor.wizard.definition.more.question'),
    hint: translate('editor.wizard.definition.more.hint', { checks }),
    sections: [
      {
        options: [
          { id: 'done', label: translate('editor.wizard.definition.more.done'), tags: [] },
          { id: MORE, label: translate('editor.wizard.definition.more.another'), tags: [] },
        ],
      },
    ],
    pinned: [],
    filters: [],
    recall: () => '',
  };
}

function systemsOf(project: EditorProject, spec: DefinitionSpec): SystemSite[] {
  if (spec.keyword !== 'Then' || spec.target === undefined) return [];
  const roots = [...new Set([spec.target.expression, ...(spec.alsoChecks ?? []).map((check) => check.target.expression)].map(rootOf))];
  return roots.flatMap((root) => project.systems.filter((system) => system.variable === root));
}

/** What the checks write besides the keyword: when an absence, or a presence waited for, is read. */
function combinatorImports(spec: ThenSpec): ImportNeed[] {
  const checks: readonly { operation: ThenOperation; absent?: boolean; budget?: AbsenceBudget }[] = [spec, ...(spec.alsoChecks ?? [])];
  const names = checks.flatMap((check) => {
    const state = check.operation === 'holdsIn' || check.operation === 'shown';
    // A state read once writes no combinator; an absence of a change verb writes `immediately()`.
    return check.budget === 'throughout' || check.budget === 'within' || (check.budget === 'immediately' && !state && check.absent === true) ? [check.budget] : [];
  });
  return [...new Set(names)].map((name) => ({ name, specifier: LIBRARY }));
}

function rootOf(expression: string): string {
  return expression.split('.')[0] ?? expression;
}

