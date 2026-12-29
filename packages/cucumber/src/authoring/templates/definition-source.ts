import { topLevelDefinitions, type DefinitionKeyword } from '../source/definition-statements';
import { addImport } from '../source/source-edits';
import type { InferredSlot } from '../planning/phrase-inference';
import { quoted, type SourceStyle } from '../source/source-style';
import { writtenCombinatorOf } from './written-combinator';

export type GivenOperation =
  | 'State'
  | 'ResourceInScope'
  | 'ActorHasAccessToScope'
  | 'ActorIs'
  | 'ActorHasRoles'
  | 'ActorProperty'
  | 'ActorSignedIn'
  | 'ActorSignedOut'
  | 'ActorHasInvalidCredentials';
/**
 * A Then that checks a system is a `Then.Fact`, the verb of its check following the family of what it reads: on the
 * screen, what appears or disappears during the When and what is shown at the check; the browser and the systems hold.
 */
export type FactCheck = 'createdIn' | 'updatedIn' | 'removedFrom' | 'changedIn' | 'requested' | 'sent' | 'appears' | 'disappears' | 'shown' | 'holdsIn';
export type ThenOperation = FactCheck | 'Result' | 'AccessDenied';

/** How the screen of a front refuses the actor (lib 128): what a `Then.UI.AccessDenied` names. */
export type RefusalForm = 'hides' | 'disables' | 'notifiedBy';

/**
 * What a `.holdsIn` reads: a key the browser keeps, rows the library reads itself (the route, the storage, the cookies,
 * a store), or a system the step reads by a function of its own.
 */
export type HeldIn = 'key' | 'rows' | 'system';

/** When an absence is read: at once, or over a window for what may come later. */
export type AbsenceBudget = 'immediately' | 'throughout' | 'within';

/**
 * What the callback of each change receives first; a state, `.shown` or `.holdsIn`, receives what it reads, named after
 * it, and so does `.changedIn`, written for what the browser keeps under one name.
 */
const RECEIVED: Readonly<Record<Exclude<FactCheck, 'holdsIn' | 'shown' | 'changedIn'>, string>> = {
  createdIn: 'created',
  updatedIn: 'updated',
  removedFrom: 'removed',
  requested: 'requests',
  sent: 'messages',
  appears: 'shown',
  disappears: 'gone',
};

export type WhenOperation = 'ActorPerforms' | 'ActorInteractsWithUI' | 'MessageReceived';

export type DefinitionSpec = GivenSpec | WhenSpec | ThenSpec;

export interface WhenSpec extends PhraseSpec {
  readonly keyword: 'When';
  readonly operation: WhenOperation;
  /** ActorPerforms: the action constant the actor performs, when the author picked one. */
  readonly action?: string;
  /** ActorPerforms: the trigger the action is performed through, when several endpoints serve it. */
  readonly actionTrigger?: string;
  /** ActorPerforms: whether the exec of the action takes an input, which the call then passes as an object. */
  readonly actionTakesInput?: boolean;
  /** MessageReceived: the step carries the message as a DocString. */
  readonly withDocString?: boolean;
  /** MessageReceived: the event constant delivered, when the author picked one. */
  readonly event?: string;
}

export interface DefinitionTarget {
  readonly expression: string;
  readonly parameter: string;
  readonly isOperation: boolean;
}

interface PhraseSpec {
  readonly pattern: string;
  readonly slots: readonly InferredSlot[];
  /** A plain definition migrated while other steps still share it: its body, played by their scenarios (lib 053). */
  readonly legacyBody?: string;
}

export interface ThenSpec extends PhraseSpec {
  readonly keyword: 'Then';
  readonly operation: ThenOperation;
  /** What a check observes or a `.holdsIn` reads; a Result reads the response, no system. */
  readonly target?: DefinitionTarget;
  /** It did not happen, or is not there. */
  readonly absent?: boolean;
  /** An absence: when it is read. */
  readonly budget?: AbsenceBudget;
  /** How long an absence watched `throughout` is watched: `3s`. */
  readonly duration?: string;
  /** False: the check reads no more than that it happened; true on an absence: a filter of what counts, left to write. */
  readonly callback?: boolean;
  // The other systems the same fact is seen in (lib 103): one check each, chained after the first.
  readonly alsoChecks?: readonly ThenCheck[];
  /** The first check's assertion, written whole: nothing left to write there. */
  readonly checkedBy?: string;
  readonly heldIn?: HeldIn;
  /** Result: the use case named in `.of`, when the scenario of the step plays it. */
  readonly resultOf?: string;
  /** AccessDenied: how the screen refuses, and what it hides, disables or notifies it by. */
  readonly refusal?: { readonly form: RefusalForm; readonly target: string };
}

export interface ThenCheck {
  readonly operation: FactCheck;
  readonly target: DefinitionTarget;
  readonly absent?: boolean;
  readonly budget?: AbsenceBudget;
  readonly duration?: string;
  readonly callback?: boolean;
  readonly checkedBy?: string;
  readonly heldIn?: HeldIn;
}

export type Preparation =
  | { readonly kind: 'unknownResource' | 'unavailable' | 'written' }
  | { readonly kind: 'succeeds'; readonly body?: string }
  | { readonly kind: 'failsWith'; readonly status: number }
  | { readonly kind: 'insert'; readonly part: string; readonly rows?: string };

/** What a fact is in one of its systems (lib 065): `.applyIn(expression, (parameter, …) => …)`. */
export interface GivenFacet {
  readonly expression: string;
  readonly parameter: string;
  readonly preparation: Preparation;
}

export interface GivenSpec extends PhraseSpec {
  readonly keyword: 'Given';
  readonly operation: GivenOperation;
  /** What a ResourceInScope sets up: `carrier.findParcel`, received as `findParcel`. */
  readonly target?: DefinitionTarget;
  readonly facets?: readonly GivenFacet[];
  // Where an access granted lives in the application; absent, it lives in the actor's credentials.
  readonly access?: GivenFacet;
  readonly roles?: readonly string[];
  readonly propertyName?: string;
  readonly motif?: string;
  /** A scope named in clear, when no slot of the phrase carries it. */
  readonly scopeLabel?: string;
}

/** Generated code, and where the author's cursor goes in it: the one thing left to write. */
export interface GeneratedSource {
  readonly text: string;
  readonly cursor: number;
}

const CURSOR = '\u0000';

/**
 * A `Given` definition as the library expects it (the operations of the documentation): the phrase, the system
 * set up or the scope's label, and a callback receiving the named slots. An external operation is stubbed with
 * `.succeedsWith(200, {})`; anything else is left for the author to write, the cursor there.
 */
export function definitionSource(spec: DefinitionSpec, style: SourceStyle): GeneratedSource {
  const generated = semanticSource(spec, style);
  return spec.legacyBody === undefined ? generated : { text: `${generated.text.replace(/;$/, '')}.forLegacyScenarios(${spec.legacyBody});`, cursor: generated.cursor };
}

function semanticSource(spec: DefinitionSpec, style: SourceStyle): GeneratedSource {
  switch (spec.keyword) {
    case 'Given':
      return givenSource(spec, style);
    case 'When':
      return whenSource(spec, style);
    case 'Then':
      return thenSource(spec, style);
  }
}

function givenSource(spec: GivenSpec, style: SourceStyle): GeneratedSource {
  const { indent } = style;
  const literal = (text: string) => quoted(text, style);
  const named = namedSlots(spec);
  const argumentLines = [literal(spec.pattern)];
  const body = `{\n${indent}${indent}${CURSOR}\n${indent}}`;

  switch (spec.operation) {
    case 'State':
      return stateSource(argumentLines, spec.facets ?? [], named, indent);
    case 'ResourceInScope': {
      // The library takes a resource's systems only by `.applyIn`; the label stays with the phrase.
      if (spec.scopeLabel !== undefined) argumentLines.push(literal(spec.scopeLabel));
      const target = spec.target!;
      const parameters = named === '' ? target.parameter : `${target.parameter}, ${named}`;
      return chainedCall('Given.ResourceInScope', argumentLines, 'applyIn', [target.expression, systemCallback(target, parameters, indent)], indent);
    }
    case 'ActorHasAccessToScope': {
      if (spec.scopeLabel !== undefined) argumentLines.push(literal(spec.scopeLabel));
      if (spec.access === undefined) return call('Given.ActorHasAccessToScope', [...argumentLines, `(${named}) => ${body}`], indent);
      const left = leavesSomethingToWrite(spec.access.preparation);
      return withCursorAtEnd(call('Given.ActorHasAccessToScope', [...argumentLines, `(${named}) => ${prepared(spec.access, left ? CURSOR : '', indent)}`], indent), !left);
    }
    case 'ActorIs':
      return withCursorAtEnd(call('Given.Actor', [...argumentLines, '({ actorName, actorType }) => Actors.create(actorName, actorType)'], indent), true);
    case 'ActorHasRoles':
      return withCursorAtEnd(call('Given.ActorHasRoles', [...argumentLines, `[${(spec.roles ?? []).map(literal).join(', ')}]`], indent), true);
    case 'ActorProperty': {
      const actor = actorParameterOf(spec);
      const fact = `{\n${indent}${indent}name: ${literal(spec.propertyName ?? '')},\n${indent}${indent}establish: (${actor}) => {\n${indent}${indent}${indent}${CURSOR}\n${indent}${indent}},\n${indent}}`;
      return call('Given.ActorHasProperty', [...argumentLines, fact], indent);
    }
    case 'ActorSignedIn':
    case 'ActorSignedOut':
      return withCursorAtEnd(call(`Given.${spec.operation}`, argumentLines, indent), true);
    case 'ActorHasInvalidCredentials':
      return call('Given.ActorHasInvalidCredentials', [...argumentLines, literal(spec.motif ?? ''), `(${named}) => ${body}`], indent);
  }
}

// No key is written for the author: which value of the step goes under which key is theirs to say, and the compiler names each key still missing.
function performed(spec: WhenSpec, style: SourceStyle): string {
  if (spec.action === undefined) return CURSOR;
  const through = spec.actionTrigger === undefined ? spec.action : `${spec.action}.by(${quoted(spec.actionTrigger, style)})`;
  return spec.actionTakesInput === true ? `${through}, {${CURSOR}}` : `${through}${CURSOR}`;
}

function withCursorAtEnd(generated: GeneratedSource, atEnd: boolean): GeneratedSource {
  return atEnd ? { text: generated.text, cursor: generated.text.length } : generated;
}

/**
 * A `When` definition: the actor performs its action — the cursor in the object it is passed, else after it —, makes
 * a gesture left to complete, or the event is delivered, the cursor on what is left to write: the event, else the message,
 * else nothing.
 */
function whenSource(spec: WhenSpec, style: SourceStyle): GeneratedSource {
  const pattern = quoted(spec.pattern, style);
  if (spec.operation === 'ActorInteractsWithUI') {
    return call('When.ActorInteractsWithUI', [pattern, `(${namedSlots(spec)}) => ${actorParameterOf(spec)}.click(${CURSOR})`], style.indent);
  }
  if (spec.operation === 'ActorPerforms') {
    return call('When.ActorPerforms', [pattern, `(${namedSlots(spec)}) => ${actorParameterOf(spec)}.performs(${performed(spec, style)})`], style.indent);
  }
  const names = [...spec.slots.map((slot) => slot.name), ...(spec.withDocString === true ? ['docString'] : [])];
  const parameters = names.length === 0 ? 'incoming' : `incoming, { ${names.join(', ')} }`;
  const message = spec.withDocString === true ? 'docString' : CURSOR;
  const delivered = spec.event === undefined ? [CURSOR, ...(spec.withDocString === true ? [message] : [])] : [spec.event, message];
  const generated = call('When.MessageReceived', [pattern, `(${parameters}) => incoming.deliver(${delivered.join(', ')})`], style.indent);
  return withCursorAtEnd(generated, generated.cursor === -1);
}

/**
 * A `Then` definition: a check receives what it observed, a `.holdsIn` reads its system, a
 * Result names by `.of` the use case whose result it reads, or leaves an empty list with the cursor in it when that use
 * case is not known — the checks themselves are the author's to write.
 */
function thenSource(spec: ThenSpec, style: SourceStyle): GeneratedSource {
  const { indent } = style;
  const named = namedSlots(spec);
  const argumentLines = [quoted(spec.pattern, style)];
  if (spec.operation === 'AccessDenied') {
    const refusal = spec.refusal === undefined ? `${CURSOR}` : `.${spec.refusal.form}(${spec.refusal.target});${CURSOR}`;
    return located(`Then.UI.AccessDenied(${quoted(spec.pattern, style)})${refusal}`);
  }
  if (spec.operation === 'Result') return resultSource(argumentLines, named, indent, spec.resultOf);
  if (spec.target === undefined) return call(`Then.${spec.operation}`, [...argumentLines, `(${named}) => {\n${indent}${indent}${CURSOR}\n${indent}}`], indent);
  const first: ThenCheck = {
    operation: spec.operation,
    target: spec.target,
    ...(spec.absent === true ? { absent: true } : {}),
    ...(spec.budget === undefined ? {} : { budget: spec.budget }),
    ...(spec.duration === undefined ? {} : { duration: spec.duration }),
    ...(spec.callback === undefined ? {} : { callback: spec.callback }),
    ...(spec.checkedBy === undefined ? {} : { checkedBy: spec.checkedBy }),
    ...(spec.heldIn === undefined ? {} : { heldIn: spec.heldIn }),
  };
  let cursorPlaced = false;
  const segments = [first, ...(spec.alsoChecks ?? [])].map((check) => {
    const segment = checkSegment(check, named, style, !cursorPlaced);
    cursorPlaced ||= segment.placesCursor;
    return segment.text;
  });
  return located(`Then.Fact(\n${argumentsBlock(argumentLines, indent)}\n)${segments.join('')};${cursorPlaced ? '' : CURSOR}`);
}

function resultSource(argumentLines: readonly string[], named: string, indent: string, useCase: string | undefined): GeneratedSource {
  const received = named === '' ? 'result' : `result, ${named}`;
  if (useCase !== undefined) return located(`Then.Result(\n${argumentsBlock(argumentLines, indent)}\n).of(${useCase}, (${received}) => {\n${indent}${CURSOR}\n});`);
  // An empty list rather than a gap: the file stays readable and the suite loads while the use case is not named, and
  // the step fails when played.
  return located(`Then.Result(\n${argumentsBlock(argumentLines, indent)}\n).of([${CURSOR}], (${received}) => {\n${indent}\n});`);
}

function combinatorSource(check: ThenCheck, style: SourceStyle): string | undefined {
  const name = writtenCombinatorOf(check);
  if (name === undefined) return undefined;
  return name === 'immediately' ? 'immediately()' : `${name}(${quoted(check.duration ?? '3s', style)})`;
}

/** One check of a fact: what it received, the body left to write — the cursor in the first one — or an absence and when it is read. */
function checkSegment(check: ThenCheck, named: string, style: SourceStyle, takesCursor: boolean): { text: string; placesCursor: boolean } {
  const { indent } = style;
  const combinator = combinatorSource(check, style);
  const timing = combinator === undefined ? [] : [combinator];
  if (check.operation === 'shown') return screenStateSegment(check, named, timing, style, takesCursor);
  if (check.operation === 'holdsIn') return heldSegment(check, named, timing, style, takesCursor);
  const received = check.operation === 'changedIn' ? check.target.parameter : RECEIVED[check.operation];
  const parameters = withNamed(received, named);
  const cursor = takesCursor ? CURSOR : '';
  if (check.absent === true) {
    const filter = check.callback === true ? [`(${parameters}) => ${guidedBody(FILTER_GUIDE(received), cursor, indent)}`] : [];
    return { text: `.not.${check.operation}(\n${argumentsBlock([check.target.expression, ...timing, ...filter], indent)}\n)`, placesCursor: filter.length > 0 && takesCursor };
  }
  if (check.callback === false) return { text: `.${check.operation}(\n${argumentsBlock([check.target.expression, ...timing], indent)}\n)`, placesCursor: false };
  if (check.checkedBy !== undefined) return { text: `.${check.operation}(\n${argumentsBlock([check.target.expression, `(${parameters}) => ${check.checkedBy}`], indent)}\n)`, placesCursor: false };
  const body = check.callback === true ? guidedBody(CHECK_GUIDE(received), cursor, indent) : emptyBody(cursor, indent);
  return { text: `.${check.operation}(\n${argumentsBlock([check.target.expression, ...timing, `(${parameters}) => ${body}`], indent)}\n)`, placesCursor: takesCursor };
}

/**
 * What holds now: a system is read by a function of the step, the cursor in it, and what it read is verified apart.
 * What the library reads itself, a key or rows of the browser, is handed to one callback.
 */
function heldSegment(check: ThenCheck, named: string, timing: readonly string[], style: SourceStyle, takesCursor: boolean): { text: string; placesCursor: boolean } {
  const absent = check.absent === true;
  const segment = (callbacks: readonly string[], placesCursor: boolean) => ({ text: `.holdsIn(\n${argumentsBlock([check.target.expression, ...timing, ...callbacks], style.indent)}\n)`, placesCursor });
  const cursor = takesCursor ? CURSOR : '';
  if ((check.heldIn ?? 'system') === 'system' && check.callback !== false) {
    // Which check says that nothing is there follows from what the reading returns, rows or one value: it is left to write.
    const verification = absent ? guidedBody(ABSENCE_GUIDE, '', style.indent) : emptyBody('', style.indent);
    return segment([`(${withNamed(check.target.parameter, named)}) => ${emptyBody(cursor, style.indent)}`, `(${withNamed('read', named)}) => ${verification}`], takesCursor);
  }
  const received = check.target.parameter;
  // Bare, a `.holdsIn` would say nothing: without a callback asked for, it says whether something is there.
  if (check.callback === false) return segment([`(${received}) => ${received}.should.${absent ? 'beEmpty()' : 'haveAtLeast(1)'}`], false);
  if (absent && check.heldIn === 'key') return segment([`(${received}) => ${received}.should.beAbsent()`], false);
  // Rows are there whatever the step says: the absence is of those the step tells apart, by values left to write.
  if (absent) return segment([`(${withNamed(received, named)}) => ${received}.where({ ${cursor} }).should.beEmpty()`], takesCursor);
  if (check.checkedBy !== undefined) return segment([`(${withNamed(received, named)}) => ${check.checkedBy}`], false);
  return segment([`(${withNamed(received, named)}) => ${emptyBody(cursor, style.indent)}`], takesCursor);
}

function withNamed(received: string, named: string): string {
  return named === '' ? received : `${received}, ${named}`;
}

function emptyBody(cursor: string, indent: string): string {
  return `{\n${indent}${indent}${cursor}\n${indent}}`;
}

/** What a page element shows at the check: visible, or under `.not` not visible, or what it shows read by a callback. */
function screenStateSegment(check: ThenCheck, named: string, timing: readonly string[], style: SourceStyle, takesCursor: boolean): { text: string; placesCursor: boolean } {
  const { indent } = style;
  const verb = check.absent === true ? 'not.shown' : 'shown';
  if (check.absent === true || check.callback === false) return { text: `.${verb}(\n${argumentsBlock([check.target.expression, ...timing], indent)}\n)`, placesCursor: false };
  const parameters = named === '' ? check.target.parameter : `${check.target.parameter}, ${named}`;
  if (check.checkedBy !== undefined) return { text: `.shown(\n${argumentsBlock([check.target.expression, ...timing, `(${parameters}) => ${check.checkedBy}`], indent)}\n)`, placesCursor: false };
  const body = `{\n${indent}${indent}${takesCursor ? CURSOR : ''}\n${indent}}`;
  return { text: `.shown(\n${argumentsBlock([check.target.expression, ...timing, `(${parameters}) => ${body}`], indent)}\n)`, placesCursor: takesCursor };
}

/** What the author writes in a callback the assistant asked for, said where it is written: it stays a body to write. */
const CHECK_GUIDE = (received: string) => `// ${received}.should.contain({ … }) passes when one of them has these values.`;
const ABSENCE_GUIDE = '// read.should.beEmpty() passes when the reading returned no row.';
const FILTER_GUIDE = (received: string) => `// Return those that count: ${received}.filter((entry) => …).`;

function guidedBody(guide: string, cursor: string, indent: string): string {
  return `{\n${indent}${indent}${guide}\n${indent}${indent}${cursor}\n${indent}}`;
}

/** One `.applyIn` per system the fact lives in (lib 065), the cursor in the first one left to write, or after them all. */
function stateSource(argumentLines: readonly string[], facets: readonly GivenFacet[], named: string, indent: string): GeneratedSource {
  let cursorPlaced = false;
  const applied = facets.map((facet) => {
    const parameters = named === '' ? facet.parameter : `${facet.parameter}, ${named}`;
    const left = leavesSomethingToWrite(facet.preparation) && !cursorPlaced;
    if (left) cursorPlaced = true;
    return `.applyIn(\n${argumentsBlock([facet.expression, `(${parameters}) => ${prepared(facet, left ? CURSOR : '', indent)}`], indent)}\n)`;
  });
  return located(`Given.Fact(\n${argumentsBlock(argumentLines, indent)}\n)${applied.join('')};${cursorPlaced ? '' : CURSOR}`);
}

function leavesSomethingToWrite(preparation: Preparation): boolean {
  if (preparation.kind === 'succeeds') return preparation.body === undefined;
  if (preparation.kind === 'insert') return preparation.rows === undefined;
  return preparation.kind === 'written';
}

function prepared(facet: GivenFacet, cursor: string, indent: string): string {
  const { parameter, preparation } = facet;
  switch (preparation.kind) {
    case 'succeeds':
      return `${parameter}.succeedsWith(200, ${preparation.body ?? `{${cursor}}`})`;
    case 'failsWith':
      return `${parameter}.failsWith(${preparation.status})`;
    case 'unknownResource':
      return `${parameter}.unknownResource()`;
    case 'unavailable':
      return `${parameter}.unavailable()`;
    case 'insert':
      return `${parameter}.${preparation.part}.insert(${preparation.rows ?? `{${cursor}}`})`;
    case 'written':
      return `{\n${indent}${indent}${cursor}\n${indent}}`;
  }
}

function call(callee: string, argumentLines: readonly string[], indent: string): GeneratedSource {
  return located(`${callee}(\n${argumentsBlock(argumentLines, indent)}\n);`);
}

function chainedCall(callee: string, argumentLines: readonly string[], method: string, methodLines: readonly string[], indent: string): GeneratedSource {
  return located(`${callee}(\n${argumentsBlock(argumentLines, indent)}\n).${method}(\n${argumentsBlock(methodLines, indent)}\n);`);
}

function argumentsBlock(lines: readonly string[], indent: string): string {
  return lines.map((line) => `${indent}${line},`).join('\n');
}

function located(text: string): GeneratedSource {
  return { text: text.replace(CURSOR, ''), cursor: text.indexOf(CURSOR) };
}

/** An external operation is stubbed, the cursor in its answer; any other system is left to set up, the cursor in the body. */
function systemCallback(target: DefinitionTarget, parameters: string, indent: string): string {
  return target.isOperation
    ? `(${parameters}) => ${target.parameter}.succeedsWith(200, {${CURSOR}})`
    : `(${parameters}) => {\n${indent}${indent}${CURSOR}\n${indent}}`;
}

function namedSlots(spec: PhraseSpec): string {
  return spec.slots.length === 0 ? '' : `{ ${spec.slots.map((slot) => slot.name).join(', ')} }`;
}

export interface ImportNeed {
  readonly name: string;
  readonly specifier: string;
  /** A name its module exports as a type only (`Actor`): a value import of it would not compile under `verbatimModuleSyntax`. */
  readonly typeOnly?: boolean;
}

const KEYWORD_ORDER: readonly DefinitionKeyword[] = ['Given', 'When', 'Then'];

/**
 * The file with the definition placed among those of its keyword, and what it needs imported: a name joins an
 * import of the same module, else a new import line takes its place among the packages or the relative paths.
 */
export function insertDefinition(source: string, generated: GeneratedSource, imports: readonly ImportNeed[], keyword: DefinitionKeyword): GeneratedSource {
  if (!source.includes('\r\n')) return insertedAmongLineFeeds(source, generated, imports, keyword);
  return withWindowsLineEndings(insertedAmongLineFeeds(source.replaceAll('\r\n', '\n'), generated, imports, keyword));
}

export function inLineEndingsOf(source: string, generated: GeneratedSource): GeneratedSource {
  return source.includes('\r\n') ? withWindowsLineEndings(generated) : generated;
}

const LINE_FEED_ALONE = /(?<!\r)\n/g;

function withWindowsLineEndings(written: GeneratedSource): GeneratedSource {
  const aloneBeforeCursor = written.text.slice(0, written.cursor).match(LINE_FEED_ALONE)?.length ?? 0;
  return { text: written.text.replace(LINE_FEED_ALONE, '\r\n'), cursor: written.cursor + aloneBeforeCursor };
}

function insertedAmongLineFeeds(source: string, generated: GeneratedSource, imports: readonly ImportNeed[], keyword: DefinitionKeyword): GeneratedSource {
  const withImports = addImports(source, imports);
  const placement = placementOf(withImports, keyword);
  if (placement.kind === 'after') {
    const prefix = `${withImports.slice(0, placement.index)}\n\n`;
    return { text: `${prefix}${generated.text}${withImports.slice(placement.index)}`, cursor: prefix.length + generated.cursor };
  }
  if (placement.kind === 'before') {
    const prefix = withImports.slice(0, placement.index);
    return { text: `${prefix}${generated.text}\n\n${withImports.slice(placement.index)}`, cursor: prefix.length + generated.cursor };
  }
  return appendTo(withImports, generated);
}

/** The source with a declaration appended after a blank line, and what it needs imported. */
function appendTo(source: string, generated: GeneratedSource): GeneratedSource {
  const head = source.trimEnd();
  const prefix = head === '' ? '' : `${head}\n\n`;
  return { text: `${prefix}${generated.text}\n`, cursor: prefix.length + generated.cursor };
}

type Placement = { readonly kind: 'after' | 'before'; readonly index: number } | { readonly kind: 'end' };

/** After the last definition of the same keyword; failing that, before the first of a later keyword; else at the end. */
function placementOf(source: string, keyword: DefinitionKeyword): Placement {
  const definitions = topLevelDefinitions(source);
  const sameKeyword = definitions.filter((definition) => definition.keyword === keyword).at(-1);
  if (sameKeyword !== undefined) return { kind: 'after', index: sameKeyword.end };
  const rank = KEYWORD_ORDER.indexOf(keyword);
  const later = definitions.find((definition) => KEYWORD_ORDER.indexOf(definition.keyword) > rank);
  if (later !== undefined) return { kind: 'before', index: later.start };
  return { kind: 'end' };
}

/** The source with these names imported: each joins an import of its module, or takes a new line among its group. */
export function addImports(source: string, imports: readonly ImportNeed[]): string {
  return imports.reduce((written, need) => addImport(written, need.name, need.specifier, need.typeOnly === true ? { typeOnly: true } : {}), source);
}

function actorParameterOf(spec: { readonly slots: readonly { readonly name: string; readonly type: string }[] }): string {
  return spec.slots.find((slot) => slot.type === 'actor')?.name ?? 'actor';
}
