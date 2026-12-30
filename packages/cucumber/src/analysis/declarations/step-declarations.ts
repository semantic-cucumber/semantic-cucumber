import path from 'node:path';
import { CHECK_VERBS } from '../../vocabulary/steps/fact-verbs';
import { actionPerformedIn, balanced, triggerChosenIn, waysWrittenIn, wayTriggersIn, type TriggerWritten } from './actions';
import { actingIn, type ActorCall } from '../phrases/actor-calls';
import { eventSentIn } from './events';
import { observedReadOf, type PhraseHead, readFacets, readObserved, ROUTE_FACADE, type FactCheckDeclaration } from '../phrases/observed-reads';
import { withoutParamFilters, writesBodyAfterStatus } from './param-filters';
import { leftToWriteIn, NOTIFICATION_CHAIN, RESULT_CHAIN, type LeftToWrite } from '../checks/left-to-write';
import { diskSources, type ProjectSources } from '../sources/project-sources';
import { blankComments, endOfCallChain, lineAt, TYPE_ARGUMENTS } from '../sources/source-text';
import { readWrittenValues, type UnreadValue } from '../sources/written-values';
import type { NarrativeRole } from '../../vocabulary/steps/narrative-role';
import { isActorsAct, operationWrittenAs, type Keyword, type SemanticOperation } from '../../vocabulary/steps/convention';
import type { StepPattern } from '../../vocabulary/steps/step-pattern';
import { posixPath } from '../../support/posix-path';
import { escapeRegExp } from '../../support/escape-regexp';
import { callsOf, mocksAtCall, parametersOf, type HelperParameter, type UnreadHelperMock } from './helper-calls/helper-calls';
import { afterTypeArguments } from './system-sites';

export type { FactCheckDeclaration };

export interface StepDeclaration {
  readonly pattern: StepPattern;
  readonly source: string;
  readonly expectsRefusal?: true;
  readonly businessRefusal?: true;
  /** The identifier a `Then.UI.RouteIs` is given in second position, as written, its page or a budget held in a constant. */
  readonly routePage?: string;
  readonly role: NarrativeRole;
  readonly operation?: SemanticOperation;
  /** The action constant the callback triggers, read as text: a call spotted, not code understood. */
  readonly performs?: string;
  /** The trigger its default body plays, when the use case has several (`.by(…)`). */
  readonly performsTrigger?: TriggerWritten;
  /** The trigger each of its other ways of doing plays, by its `.via` label. */
  readonly wayTriggers?: Readonly<Record<string, TriggerWritten>>;
  /** The line each `.via` is written on, by its label: a problem with its trigger points there, not at the phrase. */
  readonly wayLines?: Readonly<Record<string, number>>;
  /** The placeholder that acts: who acts when the phrase names several actors. */
  readonly performer?: string;
  /** What the body calls on what it was given that its step may refuse: gestures, use cases, results, its `.via` included. */
  readonly actorCalls?: readonly ActorCall[];
  /**
   * The event constant read from `incoming.deliver(…)` in a `When.MessageReceived` body, as `performs` reads
   * `.performs(…)`; resolved later to the event's id and domain by `readEvents`.
   */
  readonly receives?: string;
  /**
   * The literal array in 2nd position of an `ActorHasRoles` (`['customerRestricted']`), kept as an opaque set: a 403
   * under an explicit role context is a refusal due to the role, and the library guesses nothing more about what the
   * roles allow.
   */
  readonly roleLabels?: readonly string[];
  /**
   * The literal scope label in 2nd position of a `ResourceInScope` or an `ActorHasAccessToScope`
   *: `'another customer'`. Absent when the phrase carries its scope in a `{x:scope}`.
   */
  readonly scopeLabel?: string;
  /**
   * The fact constant in 2nd position of an `ActorProperty` (`notYetCompletedInscription`), resolved later to the
   * fact's name by `readActorProperties`.
   */
  readonly propertyRef?: string;
  /** The name of a fact declared in place, `Given.ActorHasProperty('…', { name: 'unconfirmed email', … })`. */
  readonly propertyName?: string;
  /**
   * The reason in 2nd position of an `ActorHasInvalidCredentials` (« expired token »). Apart from the role: one leads
   * to a 401, the other to a 403.
   */
  readonly authLabel?: string;
  /** The name of the default way of an actor's When, a literal in 2nd position. */
  readonly defaultWay?: string;
  /** Its other ways of doing, by their literal `.via` label. */
  readonly ways?: readonly string[];
  /** The roles, reason, scope or ways written so that the analysis could not read them. */
  readonly unreadValues?: readonly UnreadValue[];
  /**
   * The system or operation in 2nd position (`Given.Fact('…', sessions, …)`), resolved later by
   * `resolveObservedOperation`. A callback or a combinator (`together(…)`) leaves it empty.
   */
  readonly observes?: string;
  /** The systems a fact declared alone applies in, one per `.applyIn(system, …)`, in order. */
  readonly facets?: readonly string[];
  /** The checks of a `Then.Fact`, in order: what each reads, and how. */
  readonly checks?: readonly FactCheckDeclaration[];
  /**
   * `none()` in 3rd position (« no mail is sent »). Without this flag, an assertion of absence would show up as an
   * outbound effect, the exact opposite of what it says.
   */
  readonly absent?: boolean;
  /**
   * The dependencies the body mocks (`carrier.findParcel`, `mailbox`). `failing` tells an outage (`unavailable`,
   * `fails`, a 5xx `failsWith`) from an answer (`succeedsWith`, `unknownResource`, a 4xx `failsWith`): that is
   * how the report says, per action, which dependencies have a tested failure.
   */
  readonly deps?: readonly OpDependency[];
  /** The mocks of a helper the step calls that the analysis cannot follow to a system: left out of `deps`, said by `check`. */
  readonly unreadHelperMocks?: readonly UnreadHelperMock[];
  /** The former body chained by `.forLegacyScenarios(…)`, and the stubs it sets. */
  readonly legacy?: { readonly deps: readonly OpDependency[] };
  /** The places its facets and checks leave empty, to write. */
  readonly leftToWrite?: readonly LeftToWrite[];
  readonly file: string;
  readonly line: number;
}

export function isSemanticDeclaration(declaration: Pick<StepDeclaration, 'operation'>): boolean {
  return declaration.operation !== undefined;
}

export interface OpDependency {
  readonly op: string;
  readonly failing: boolean;
  /** The stub answers something the application reads: a body, or a business refusal. Absent otherwise. */
  readonly answered?: true;
}

/** How a body stubs an operation: put down, and answering something the application reads. */
export interface StubMode {
  readonly failing: boolean;
  readonly answered: boolean;
}

/** Two stubs of one operation: a failure, like an answer, wins over its absence. */
function mergedMode(previous: StubMode | undefined, next: StubMode): StubMode {
  return previous === undefined ? next : { failing: previous.failing || next.failing, answered: previous.answered || next.answered };
}

const ROLE_OF: Record<string, NarrativeRole> = {
  Given: 'context',
  When: 'action',
  Then: 'outcome',
};

/**
 * Scans the whole content rather than line by line: an expression on the next line is common, and missing it silently
 * drops the analysis's coverage. A second segment is tolerated (`Then.UI.RouteIs(`), otherwise the whole
 * phrase was invisible; the meaning is read from the first segment (`matched[3]`), or from the facade it names.
 */
const OPENING = new RegExp(String.raw`(^|[\s;{(])(Given|When|Then)(?:\.([A-Za-z]+))?(?:\.([A-Za-z]+))?${TYPE_ARGUMENTS}\s*\(\s*`, 'g');

const FACADE_OPERATIONS: Readonly<Record<string, SemanticOperation>> = { [ROUTE_FACADE]: 'Fact', 'UI.AccessDenied': 'Result', 'UI.BusinessRefusal': 'Fact' };

const REFUSAL_OF_FACADE: Readonly<Record<string, PhraseHead['refusal']>> = { 'UI.AccessDenied': 'access', 'UI.BusinessRefusal': 'business' };

function phraseHeadOf(matched: RegExpExecArray): PhraseHead {
  const facade = matched[4] === undefined ? undefined : `${matched[3]}.${matched[4]}`;
  const operation = facade === undefined ? operationWrittenAs(matched[2] as Keyword, matched[3] ?? '') : FACADE_OPERATIONS[facade];
  return { operation, facade: facade === ROUTE_FACADE ? facade : undefined, refusal: facade === undefined ? undefined : REFUSAL_OF_FACADE[facade] };
}

/** By text, not by running: the checker must work on a project whose step definitions do not load, which is when it is needed. */
export function readDeclarations(file: string, root: string, helpers: StubHelpers = new Map(), sources: ProjectSources = diskSources, pages: ReadonlySet<string> = new Set()): StepDeclaration[] {
  const content = blankComments(sources.read(file));
  const relative = posixPath(path.relative(root, file) || path.basename(file));
  const found: StepDeclaration[] = [];

  OPENING.lastIndex = 0;
  let opening: RegExpExecArray | null;

  while ((opening = OPENING.exec(content)) !== null) {
    const matched: RegExpExecArray = opening;
    const role = ROLE_OF[matched[2] ?? ''];
    const pattern = readPattern(content.slice(OPENING.lastIndex));
    if (role === undefined || pattern === undefined) continue;

    const head = phraseHeadOf(matched);
    const { operation } = head;

    // Where the declaration ends, its chained calls included: what follows it, a helper written before the next step
    // for one, is no part of it.
    const parenthesis = matched.index + matched[0].trimEnd().length - 1;
    const end = endOfCallChain(content, parenthesis) ?? nextOpening(content);
    const { semantic: body, legacy: legacyBody } = splitLegacyBody(content.slice(OPENING.lastIndex, end));
    const performs = actionPerformedIn(body);
    const performsTrigger = performs === undefined ? undefined : triggerChosenIn(firstWayOf(body));
    const wayTriggers = isActorsAct(operation) ? wayTriggersIn(body) : {};
    const wayLines = Object.fromEntries(waysWrittenIn(body).map((way) => [way[2]!, lineAt(content, OPENING.lastIndex + way.index)]));
    const receives = operation === 'MessageReceived' ? eventSentIn(body) : undefined;
    const afterFirstArg = pastStepOptions(operation, content.slice(OPENING.lastIndex + pattern.consumed));
    const propertyRef = operation === 'ActorProperty' ? readObserved(afterFirstArg) : undefined;
    // A stub set in the fact's `establish` comes before the act: the act depends on that partner.
    const dependencies = dependencyFields(readDeps(resolvingSystemAliases(body, operation, afterFirstArg), helpers, propertyRef));
    const { roleLabels, scopeLabel, authLabel, defaultWay, propertyName, ways, unread } = readWrittenValues(operation, {
      content,
      file,
      relative,
      argumentsFrom: content.length - afterFirstArg.length,
      bodyFrom: OPENING.lastIndex,
      bodyTo: OPENING.lastIndex + body.length,
      sources,
    });
    const { observes, absent, checks, routePage } = observedReadOf(head, afterFirstArg, body, pages);
    const facets = operation === 'State' || operation === 'ResourceInScope' ? readFacets(body) : [];
    const leftToWrite = leftToWriteIn(content, OPENING.lastIndex, OPENING.lastIndex + body.length, [...(operation === 'Result' ? [RESULT_CHAIN] : ['applyIn', ...CHECK_VERBS]), ...(head.refusal === undefined ? [] : [NOTIFICATION_CHAIN])]);

    const at = matched.index + (matched[1] ?? '').length;
    const { consumed: _consumed, ...patternRead } = pattern;
    found.push({
      ...patternRead,
      role,
      ...(operation === undefined ? {} : { operation }), ...(head.refusal === 'access' ? { expectsRefusal: true as const } : {}), ...(head.refusal === 'business' ? { businessRefusal: true as const } : {}),
      ...(performs === undefined ? {} : { performs }),
      ...actingIn(operation, body),
      ...(performsTrigger === undefined ? {} : { performsTrigger }),
      ...(Object.keys(wayTriggers).length === 0 ? {} : { wayTriggers, wayLines }),
      ...(receives === undefined ? {} : { receives }),
      ...(roleLabels === undefined ? {} : { roleLabels }),
      ...(scopeLabel === undefined ? {} : { scopeLabel }),
      ...(propertyRef === undefined ? {} : { propertyRef }),
      ...(propertyName === undefined ? {} : { propertyName }),
      ...(authLabel === undefined ? {} : { authLabel }),
      ...(defaultWay === undefined ? {} : { defaultWay }),
      ...(ways.length === 0 ? {} : { ways }),
      ...(unread.length === 0 ? {} : { unreadValues: unread }),
      ...(observes === undefined ? {} : { observes }), ...(routePage === undefined ? {} : { routePage }),
      ...(facets.length === 0 ? {} : { facets }),
      ...(checks.length === 0 ? {} : { checks }),
      ...(absent ? { absent: true } : {}),
      ...dependencies,
      ...(legacyBody === undefined ? {} : { legacy: { deps: readDeps(legacyBody, helpers, undefined).deps } }),
      ...(leftToWrite.length === 0 ? {} : { leftToWrite }),
      file: relative,
      line: lineAt(content, at),
    });
  }

  return found;
}

/** Cucumber's options come 2nd: what qualifies the phrase is read after them. `ActorProperty`'s object is its fact. */
function pastStepOptions(operation: SemanticOperation | undefined, rest: string): string {
  if (operation === undefined || operation === 'ActorProperty') return rest;
  const opening = /^\s*,\s*\{/.exec(rest);
  if (opening === null) return rest;
  const literal = balanced(rest, opening[0].length - 1);
  if (literal === undefined || !isStepOptionsLiteral(literal)) return rest;
  return rest.slice(opening[0].length + literal.length + 1);
}

function isStepOptionsLiteral(literal: string): boolean {
  const keys = [...topLevelOf(literal).matchAll(/(?:^|,)\s*([\w$]+)\s*:/g)].map((match) => match[1]);
  return keys.every((key) => key === 'timeout' || key === 'wrapperOptions');
}

/** An object literal's body with its nested blocks and calls emptied, so only its own fields remain. */
function topLevelOf(literal: string): string {
  let previous: string;
  let current = literal;
  do {
    previous = current;
    current = current.replace(/\{[^{}]*\}|\([^()]*\)|\[[^[\]]*\]/g, '');
  } while (current !== previous);
  return current;
}

/** A declaration's text before `.forLegacyScenarios(`, which is the semantic one, and the former body after it. */
function splitLegacyBody(body: string): { readonly semantic: string; readonly legacy?: string } {
  const at = body.indexOf(LEGACY_CHAIN);
  return at === -1 ? { semantic: body } : { semantic: body.slice(0, at), legacy: body.slice(at + LEGACY_CHAIN.length) };
}

const LEGACY_CHAIN = '.forLegacyScenarios(';

/**
 * A fact's callback receives its system first: `(readProduct, { sku }) => readProduct.succeedsWith(200, …)` stubs
 * `catalog.readProduct`. The parameter is read as the system it stands for, so a stub set through it keeps its name.
 */
function resolvingSystemAliases(body: string, operation: SemanticOperation | undefined, afterFirstArg: string): string {
  if (operation !== 'State' && operation !== 'ResourceInScope') return body;
  const aliases = [...body.matchAll(FACET_ALIAS)].map((match) => ({ system: match[1] ?? '', alias: match[2] ?? '' }));
  const shortForm = SHORT_FORM_ALIAS.exec(afterFirstArg);
  if (shortForm !== null) aliases.push({ system: shortForm[1] ?? '', alias: shortForm[3] ?? '' });
  return aliases
    .filter(({ system, alias }) => alias !== '' && alias !== system)
    .reduce((text, { system, alias }) => text.replace(new RegExp(String.raw`(?<![\w$.])${escapeRegExp(alias)}(?![\w$])`, 'g'), system), body);
}

const PATH = String.raw`[\p{L}\p{N}_$]+(?:\.[\p{L}\p{N}_$]+)*`;
const FIRST_PARAMETER = String.raw`(?:async\s+)?(?:function\s*[\w$]*\s*)?\(\s*(?:this\s*:[^,()]+,\s*)?([A-Za-z_$][\w$]*)\b`;
const FACET_ALIAS = new RegExp(String.raw`\.applyIn\(\s*(${PATH})\s*,\s*${FIRST_PARAMETER}`, 'gu');
const SHORT_FORM_ALIAS = new RegExp(
  String.raw`^\s*,\s*(${PATH})\s*,\s*(?:(?:within|throughout)\s*\([^)]*\)\s*,\s*)?(?:(['"\x60])(?:(?!\2)[^\\]|\\.)*\2\s*,\s*)?${FIRST_PARAMETER}`,
  'u',
);

/**
 * `<dependency>.<mode>(` (`carrier.findParcel.succeedsWith(`, `mailbox.fails(`). Only an outage is a failure
 *: `unavailable`, `fails`, a `failsWith` of a 5xx or of a non-literal status; `succeedsWith`, `succeedsWithFile`, `merges`, `unknownResource`
 * and a literal 4xx `failsWith` give a business answer. Shared by the step reader and the helper reader.
 */
function stubbedOpsIn(source: string): Map<string, StubMode> {
  const body = withoutParamFilters(source);
  const byOp = new Map<string, StubMode>();
  const record = (op: string | undefined, verb: string | undefined, args: string): void => {
    if (op === undefined) return;
    byOp.set(op, mergedMode(byOp.get(op), { failing: simulatesFailure(verb, args), answered: answersSomething(verb, args) }));
  };
  const argumentsAfter = (match: RegExpExecArray): string => body.slice(match.index + match[0].length);
  const direct = /\b([\p{L}\p{N}_$]+(?:\.[\p{L}\p{N}_$]+)*)\.(succeedsWithFile|succeedsWith|merges|unknownResource|unavailable|failsWith|fails)\s*\(/gu;
  let m: RegExpExecArray | null;
  while ((m = direct.exec(body)) !== null) record(m[1], m[2], argumentsAfter(m));

  // `op.whenBody.equals(…).succeedsWith(…)`: the op heads the chain, the terminal verb ends it, a matcher in between.
  const fluent =
    /\b([\p{L}\p{N}_$]+(?:\.[\p{L}\p{N}_$]+)*)\.whenBody\b[\s\S]*?\.(succeedsWithFile|succeedsWith|merges|unknownResource|unavailable|failsWith)\s*\(/gu;
  while ((m = fluent.exec(body)) !== null) record(m[1], m[2], argumentsAfter(m));

  return byOp;
}

/** A partner down, as opposed to a partner that answers no: a 404 or a 409 is an answer the code must handle. */
function simulatesFailure(verb: string | undefined, args: string): boolean {
  if (verb === 'succeedsWith' || verb === 'succeedsWithFile' || verb === 'merges' || verb === 'unknownResource') return false;
  if (verb !== 'failsWith') return true;
  const status = /^\s*(?:\{[^{}]*\}\s*,\s*)?(\d{3})\b/.exec(args)?.[1];
  return status === undefined || !status.startsWith('4');
}

/** A stub whose answer the application reads: a body it returns (`succeedsWith(200)` returns none), or a refusal it must handle. */
function answersSomething(verb: string | undefined, args: string): boolean {
  if (verb === 'succeedsWith') return writesBodyAfterStatus(args);
  if (verb === 'merges' || verb === 'succeedsWithFile') return true;
  return verb === 'unknownResource' || (verb === 'failsWith' && !simulatesFailure(verb, args));
}

/** The ops a step mocks, and the mocks of its helpers it does not let the analysis follow to a system. */
interface StepMocks {
  readonly deps: OpDependency[];
  readonly unread: UnreadHelperMock[];
}

/**
 * Including through a helper: `catalogProducts.areListed(…)` whose body calls `catalog.readProduct.succeedsWith`. Each call
 * of a known helper adds the ops it mocks, its parameters read as what the call passes them.
 */
function readDeps(body: string, helpers: StubHelpers = new Map(), fact?: string): StepMocks {
  const byOp = stubbedOpsIn(body);
  const unread: UnreadHelperMock[] = [];
  for (const [name, read] of helpers) {
    // A fact's constant is named, not called: its establish mocks with no argument to follow.
    for (const passed of name === fact ? [[]] : callsOf(body, name)) unread.push(...addMocksAtCall(byOp, name, read, passed));
  }
  const deps = [...byOp.entries()].map(([op, { failing, answered }]) => ({ op, failing, ...(answered ? { answered: true as const } : {}) }));
  return { deps, unread: unread.filter((said, at) => unread.findIndex((other) => JSON.stringify(other) === JSON.stringify(said)) === at) };
}

function dependencyFields({ deps, unread }: StepMocks): Pick<StepDeclaration, 'deps' | 'unreadHelperMocks'> {
  return { ...(deps.length > 0 ? { deps } : {}), ...(unread.length > 0 ? { unreadHelperMocks: unread } : {}) };
}

/** A helper that mocks: its parameters, what it mocks named through them, what it mocks that no call can follow. */
export interface StubHelper {
  readonly parameters: readonly HelperParameter[];
  readonly ops: ReadonlyMap<string, StubMode>;
  readonly unread: readonly UnreadHelperMock[];
}

/** Helper name → what each of its definitions mocks: two classes may each have a method of that name. */
export type StubHelpers = ReadonlyMap<string, readonly StubHelper[]>;

// The call does not say which definition of a shared name it reaches: each adds its mocks, and what one of them cannot
// follow is not said, the call perhaps reaching another.
function addMocksAtCall(ops: Map<string, StubMode>, name: string, read: readonly StubHelper[], passed: readonly string[]): UnreadHelperMock[] {
  const unread: UnreadHelperMock[] = [];
  for (const helper of read) {
    const atCall = mocksAtCall(name, helper.parameters, helper.ops, passed, mergedMode);
    for (const [op, mode] of atCall.ops) ops.set(op, mergedMode(ops.get(op), mode));
    if (read.length === 1) unread.push(...atCall.unread, ...helper.unread);
  }
  return unread;
}

const NOT_A_DEF = new Set([
  'if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'do', 'else',
  'with', 'typeof', 'await', 'case', 'delete', 'void', 'new', 'in', 'of', 'yield', 'throw',
]);

interface HelperDefinition {
  readonly name: string;
  readonly body: string;
  readonly parameters: string;
}

function collectDefinitions(content: string, into: HelperDefinition[]): void {
  // Tolerates a return type annotation between parameters and body: `async areListed(…): Promise<void> {`.
  const head = /(?:^|[^.\w$])(?:async\s+)?(?:function\s+)?([A-Za-z_$][\w$]*)\s*\(([^()]*)\)\s*(?::[^{;]+)?\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = head.exec(content)) !== null) {
    const name = m[1];
    if (name === undefined || NOT_A_DEF.has(name)) continue;
    const body = balanced(content, m.index + m[0].length - 1);
    if (body !== undefined) into.push({ name, body, parameters: m[2] ?? '' });
  }
  const arrow = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:\(([^()]*)\)|([A-Za-z_$][\w$]*))\s*(?::[^={;]+)?=>\s*\{/g;
  while ((m = arrow.exec(content)) !== null) {
    const name = m[1];
    if (name === undefined) continue;
    const body = balanced(content, m.index + m[0].length - 1);
    if (body !== undefined) into.push({ name, body, parameters: m[2] ?? m[3] ?? '' });
  }
  // A fact's `establish` sets stubs as much as a helper does, but the step names the fact's constant
  // rather than calling it: the constant is a definition whose body is its declaration object.
  const fact = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?=\s*new\s+ActorProperty\b/g;
  const declarationObject = /[^{;]*\{/y;
  while ((m = fact.exec(content)) !== null) {
    declarationObject.lastIndex = afterTypeArguments(content, fact.lastIndex);
    if (m[1] === undefined || !declarationObject.test(content)) continue;
    const body = balanced(content, declarationObject.lastIndex - 1);
    if (body !== undefined) into.push({ name: m[1], body, parameters: '' });
  }
}

/**
 * A method whose body mocks operations is a stub helper; a step calling it depends on them. Calls between helpers are
 * followed to a fixed point, so a helper calling another inherits its mocks. Nothing project-specific.
 */
export function readStubHelpers(sources: readonly string[]): StubHelpers {
  const defs: HelperDefinition[] = [];
  for (const source of sources) collectDefinitions(blankComments(source), defs);
  const byName = new Map<string, HelperDefinition[]>();
  for (const def of defs) byName.set(def.name, [...(byName.get(def.name) ?? []), def]);
  const read = new Map<HelperDefinition, StubHelper>();
  const helpers = new Map<string, StubHelper[]>();
  for (const def of defs) {
    const helper = expandedHelper(def, byName, new Set([def]), read).helper;
    if (helper.ops.size > 0 || helper.unread.length > 0) helpers.set(def.name, [...(helpers.get(def.name) ?? []), helper]);
  }
  return helpers;
}

// A helper read whole is kept and read once; one read while a cycle left a callee out is read again from elsewhere.
function expandedHelper(
  def: HelperDefinition,
  byName: ReadonlyMap<string, readonly HelperDefinition[]>,
  reading: ReadonlySet<HelperDefinition>,
  read: Map<HelperDefinition, StubHelper>,
): { readonly helper: StubHelper; readonly whole: boolean } {
  const known = read.get(def);
  if (known !== undefined) return { helper: known, whole: true };
  const ops = stubbedOpsIn(def.body);
  const unread: UnreadHelperMock[] = [];
  let whole = true;
  for (const [name, callees] of byName) {
    if (name === def.name) continue;
    for (const passed of callsOf(def.body, name)) {
      const reached = callees.filter((callee) => !reading.has(callee));
      if (reached.length < callees.length) whole = false;
      const expanded = reached.map((callee) => expandedHelper(callee, byName, new Set([...reading, callee]), read));
      if (expanded.some((each) => !each.whole)) whole = false;
      unread.push(...addMocksAtCall(ops, name, expanded.map((each) => each.helper), passed));
    }
  }
  const helper = { parameters: parametersOf(def.parameters), ops, unread };
  if (whole) read.set(def, helper);
  return { helper, whole };
}

function nextOpening(content: string): number {
  const from = OPENING.lastIndex;
  const next = new RegExp(OPENING.source, 'g');
  next.lastIndex = from;

  return next.exec(content)?.index ?? content.length;
}

/**
 * A regex literal must account for escaped slashes and character classes, otherwise `\/v1\/orders` ends at its first
 * slash and two thirds of the corpus become invisible, as happened before.
 */
function readPattern(
  rest: string,
): { pattern: StepPattern; source: string; consumed: number } | undefined {
  const asRegExp = /^\/((?:\\.|\[(?:\\.|[^\]])*\]|[^/\\[])+)\/([gimsuy]*)(?=\s*[,)]|\s*$)/my.exec(rest);
  if (asRegExp !== null) {
    try {
      return {
        pattern: new RegExp(asRegExp[1] ?? '', asRegExp[2] ?? ''),
        source: `/${asRegExp[1]}/`,
        consumed: asRegExp[0].length,
      };
    } catch {
      // An expression Node refuses to compile: no guessing.
      return undefined;
    }
  }

  const asString = /^(['"`])((?:\\.|(?!\1)[^\\])*)\1(?=\s*[,)]|\s*$)/m.exec(rest);
  if (asString !== null) {
    const text = (asString[2] ?? '').replace(/\\(.)/g, '$1');
    return { pattern: text, source: text, consumed: asString[0].length };
  }

  return undefined;
}

// The default way is the body before the first `.via(`: each way plays its own trigger.
function firstWayOf(body: string): string {
  return body.split(/\.via\s*\(/u)[0] ?? body;
}
