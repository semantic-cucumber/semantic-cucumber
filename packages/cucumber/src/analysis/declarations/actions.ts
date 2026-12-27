/**
 * An action brings what a route does not say (« Book a shipment » rather than
 * `POST /v1/shipments/new`), but the link to the sentence that triggers it lives in a callback body. The analysis
 * enters it as little as possible: it looks for a `performs` call, it does not understand the code.
 */

/** `\w` stops at the first non-ASCII character: a constant named `démarrer` was invisible, and a French corpus with it. */
export const IDENT = String.raw`[\p{L}\p{N}_$]+`;

/**
 * A name may be qualified by its namespace (`Actors.Human`, `Systems.Mailbox`): the first segment alone yields the
 * namespace, which no class bears.
 */
export const QUALIFIED_IDENT = String.raw`${IDENT}(?:\.${IDENT})?`;

import { readConstantValues, splitTopLevel } from '../sources/constant-values';
import type { ProjectSources } from '../sources/project-sources';
import { blankComments, blankCommentsAndStrings, blankEveryComment, callArguments, lineAt, literalField, literalOf, objectEntries, TYPE_ARGUMENTS } from '../sources/source-text';
import { HTTP_ACCESSES, type HttpAccess } from '../../vocabulary/outcome-kind';

export interface HttpRoute {
  readonly method: string;
  readonly path: string;
  /**
   * The first OpenAPI `tag`: a universal signal, never a project idiom. Absent from a route an action or a tsoa
   * `routes.ts` declares, which have no tag.
   */
  readonly tag?: string;
}

export interface ActionDeclaration {
  /** The constant's name, the only link to the body that uses it. */
  readonly name: string;
  readonly description: string;
  /**
   * The incoming HTTP routes the use case declares: one, or one per trigger when several endpoints serve it.
   * Empty when none is declared: nothing is guessed from the `exec`.
   */
  readonly routes: readonly HttpRoute[];
  /** The domain of the folder the action is declared in (`domains/<d>/`); absent outside one. */
  readonly domain?: string;
  /** The access the action declares (`access:`), written or through a constant; absent when unread. */
  readonly access?: HttpAccess;
  /** Why an HTTP action's access could not be read: `check` refuses it, but a value it cannot follow. */
  readonly accessProblem?: AccessProblem;
  /** The event its `message` entry names: the constant, or the action's own name for an event declared in it. */
  readonly message?: string;
  /** Its triggers, when several endpoints serve it (`http: { <name>: { route, access, exec } }`). */
  readonly triggers?: readonly TriggerDeclaration[];
  /** Why the declaration itself is refused: nothing triggers the action, or a route lacks its method or path. */
  readonly shapeProblem?: ShapeProblem;
  /** What its `ui` entry says, for a use case of the screen; its routes are then empty. */
  readonly ui?: UiDeclaration;
}

export interface UiDeclaration {
  readonly access?: HttpAccess;
  /** The pages its execs open, `actor.open(<page>)`, as the constants they name. */
  readonly pages: readonly string[];
  /** The page each entry starts on, with that entry's own access: what `check` sets against the page's. */
  readonly starts: readonly { readonly page: string; readonly access?: HttpAccess }[];
  /** The use case's line. */
  readonly line: number;
  readonly triggers?: readonly string[];
  /** An exec opens no page the reading can name (a variable, a helper, nothing), at the use case's line. */
  readonly startUnread?: { readonly line: number };
  /** What an exec does that only a step may, `merchant.performs` or `merchant.resultOf`. */
  readonly performed?: readonly string[];
}

/** One endpoint of a use case several serve: what its own entry declares. */
export interface TriggerDeclaration {
  readonly name: string;
  readonly routes: readonly HttpRoute[];
  readonly access?: HttpAccess;
  readonly accessProblem?: AccessProblem;
}

export interface ShapeProblem {
  readonly line: number;
  readonly cause: 'noEntry' | 'routeIncomplete';
}

export interface AccessProblem {
  readonly line: number;
  readonly expression?: string;
  readonly cause: 'missing' | 'call' | 'unfollowed' | 'unknown' | 'mixed';
}

/**
 * Finds the use cases the project declares, `UseCases.create({ description, http })`. The domain is the folder's.
 * Conservative reading: a computed description is not guessed, and the action is left out.
 */
export function readActions(source: string, folderDomain?: string, file?: string, sources?: ProjectSources): ActionDeclaration[] {
  const content = blankComments(source);
  const calls = new RegExp(String.raw`(?:const|let|var)\s+(${IDENT})\s*=\s*UseCases\.create${TYPE_ARGUMENTS}\s*\(\s*\{`, 'gu');
  const found: ActionDeclaration[] = [];

  let call: RegExpExecArray | null;
  while ((call = calls.exec(content)) !== null) {
    const name = call[1];
    const body = balanced(content, calls.lastIndex - 1);
    if (name === undefined || body === undefined) continue;

    const written = fieldExpression(body, 'description');
    const description = written === undefined ? undefined : literalOf(written);
    if (description === undefined) continue;

    const line = lineAt(content, call.index);
    const http = objectField(body, 'http');
    const ui = objectField(body, 'ui');
    const message = messageEntryOf(body, name);
    const located = file === undefined ? { file: SOURCE_ONLY, source } : { file, source, sources };
    if (ui !== undefined) {
      found.push({ name, description, ...(folderDomain === undefined ? {} : { domain: folderDomain }), ...uiEntryOf(ui, line, located) });
      continue;
    }
    found.push({
      name,
      description,
      ...(folderDomain === undefined ? {} : { domain: folderDomain }),
      ...(http === undefined
        ? { routes: [], ...(message === undefined ? { shapeProblem: { line, cause: 'noEntry' } } : {}) }
        : isTriggerTable(http)
          ? triggersEntryOf(http, line, located)
          : httpEntryOf(http, line, located)),
      ...(message === undefined ? {} : { message }),
    });
  }

  return found;
}

const SOURCE_ONLY = '<source>';

type Located = { readonly file: string; readonly source?: string; readonly sources?: ProjectSources };

/** What the http section of an action says: its routes and its access. Never an actor: whoever performs it, the application decides. */
function httpEntryOf(
  http: string,
  line: number,
  located: { readonly file: string; readonly source?: string; readonly sources?: ProjectSources },
): Omit<ActionDeclaration, 'name' | 'description' | 'domain'> {
  const declared = declaredRoutesIn(http);
  const routes = declared.filter((route): route is HttpRoute => route.method !== undefined && route.path !== undefined);
  return {
    routes,
    ...(routes.length < declared.length ? { shapeProblem: { line, cause: 'routeIncomplete' } } : {}),
    ...accessOf(http, line, located),
  };
}

/** What the ui section of a use case says: its access, the pages its execs open. */
function uiEntryOf(ui: string, line: number, located: Located): Omit<ActionDeclaration, 'name' | 'description' | 'domain'> {
  const entries = isTriggerTable(ui) ? namedEntriesOf(ui) : [{ name: undefined, entry: ui }];
  const read = entries.map(({ name, entry }) => ({ name, entry, opened: openedPageOf(entry), ...accessOf(entry, line, located) }));
  const accesses = new Set(read.map((entry) => entry.access));
  const access = accesses.size === 1 ? [...accesses][0] : undefined;
  const accessProblem = read.find((entry) => entry.accessProblem !== undefined)?.accessProblem ?? mixedAccesses(read, accesses, line);
  const triggers = read.flatMap(({ name }) => (name === undefined ? [] : [name]));
  const performed = read.flatMap(({ entry }) => actsOnActorsOfExec(entry));
  const pages = [...new Set(read.flatMap(({ opened }) => (opened === undefined ? [] : [opened])))];
  return {
    routes: [],
    ...(accessProblem === undefined ? {} : { accessProblem }),
    ui: {
      ...(access === undefined ? {} : { access }),
      pages,
      starts: read.flatMap(({ opened, access: own }) => (opened === undefined ? [] : [{ page: opened, ...(own === undefined ? {} : { access: own }) }])),
      line,
      ...(triggers.length === 0 ? {} : { triggers }),
      ...(read.some(({ opened }) => opened === undefined) ? { startUnread: { line } } : {}),
      ...(performed.length === 0 ? {} : { performed }),
    },
  };
}

/** The use cases an exec plays or reads on an actor it was given: called on anything else, `resultOf` may be the project's own. */
function actsOnActorsOfExec(entry: string): string[] {
  const code = blankCommentsAndStrings(entry);
  const parameters = parametersOfExec(code) ?? [];
  const received = parameters.flatMap(namesBoundBy);
  const undestructured = parameters.filter((parameter) => !parameter.trim().startsWith('{')).flatMap(namesBoundBy);
  const act = new RegExp(String.raw`(?<![\p{L}\p{N}_$.])(?:(${IDENT})\s*\??\.\s*)?(${IDENT})\s*\??\.\s*(performs|resultOf)\s*(?:<[^()]*>)?\(`, 'gu');
  return [...code.matchAll(act)].flatMap(([, owner, receiver, member]) => {
    if (owner === undefined) return received.includes(receiver!) ? [`${receiver}.${member}`] : [];
    return undestructured.includes(owner) ? [`${owner}.${receiver}.${member}`] : [];
  });
}

function mixedAccesses(read: readonly { readonly name?: string; readonly access?: HttpAccess }[], accesses: ReadonlySet<HttpAccess | undefined>, line: number): AccessProblem | undefined {
  if (accesses.size < 2) return undefined;
  return { line, cause: 'mixed', expression: read.map(({ name, access }) => `${name} ${access}`).join(', ') };
}

/** The page constant an exec opens, `actor.open(OrderPage, …)`; never the actor, nor a key of the input the exec receives. */
function openedPageOf(entry: string): string | undefined {
  const opened = new RegExp(String.raw`\.open\(\s*(${IDENT}(?:\.${IDENT})*)\s*[,)]`, 'u').exec(entry)?.[1];
  const received = (parametersOfExec(entry) ?? []).flatMap(namesBoundBy);
  return opened === undefined || received.includes(opened.split('.')[0]!) ? undefined : opened;
}

export function namedEntriesOf(table: string): { readonly name: string; readonly entry: string }[] {
  return splitTopLevel(table).flatMap((entry) => {
    const named = new RegExp(String.raw`^['"]?(${IDENT})['"]?\s*:\s*\{`, 'u').exec(entry);
    const inside = named === null ? undefined : balanced(entry, named[0].length - 1);
    return named?.[1] === undefined || inside === undefined ? [] : [{ name: named[1], entry: inside }];
  });
}

// A single entry writes its route and its exec; a table names its triggers, each an object.
export function isTriggerTable(http: string): boolean {
  return !splitTopLevel(http).some((entry) => /^['"]?(?:exec|route|access)['"]?\s*:/u.test(entry));
}

/** What a table of triggers says: each trigger as its own entry, the use case holding their routes. */
function triggersEntryOf(
  http: string,
  line: number,
  located: { readonly file: string; readonly source?: string; readonly sources?: ProjectSources },
): Omit<ActionDeclaration, 'name' | 'description' | 'domain'> {
  const read = namedEntriesOf(http).map(({ name, entry }) => ({ name, entry: httpEntryOf(entry, line, located) }));
  const complete = read.filter(({ entry }) => entry.shapeProblem === undefined);
  const triggers: TriggerDeclaration[] = complete.map(({ name, entry }) => ({
    name,
    routes: entry.routes,
    ...(entry.access === undefined ? {} : { access: entry.access }),
    ...(entry.accessProblem === undefined ? {} : { accessProblem: entry.accessProblem }),
  }));
  const accesses = new Set(triggers.map((trigger) => trigger.access));
  const access = accesses.size === 1 ? [...accesses][0] : undefined;
  const accessProblem = triggers.find((trigger) => trigger.accessProblem !== undefined)?.accessProblem;
  return {
    routes: triggers.flatMap((trigger) => trigger.routes),
    triggers,
    ...(complete.length < read.length ? { shapeProblem: { line, cause: 'routeIncomplete' } } : {}),
    ...(access === undefined ? {} : { access }),
    ...(accessProblem === undefined ? {} : { accessProblem }),
  };
}

/**
 * The event of a `message` entry: the constant it names, or the action itself when the entry declares the event
 * (`message: Messages.create({ … })`), which `readEvents` then reads under the action's name.
 */
function messageEntryOf(body: string, action: string): string | undefined {
  const expression = fieldExpression(body, 'message');
  if (expression === undefined) return undefined;
  if (/^Messages\.create\b/u.test(expression)) return action;
  return new RegExp(String.raw`^${IDENT}$`, 'u').test(expression) ? expression : undefined;
}

/** The inside of an object a field holds (`http: { … }`), or `undefined` when the field holds something else. */
export function objectField(body: string, field: string): string | undefined {
  const expression = fieldExpression(body, field);
  return expression?.startsWith('{') ? balanced(expression, 0) : undefined;
}

/** The access an HTTP action declares, written or through a constant, or why it could not be read. */
function accessOf(
  body: string,
  line: number,
  located: { readonly file: string; readonly source?: string; readonly sources?: ProjectSources },
): { readonly access?: HttpAccess; readonly accessProblem?: AccessProblem } {
  const expression = fieldExpression(body, 'access');
  if (expression === undefined) return { accessProblem: { line, cause: 'missing' } };
  const reading = readConstantValues(expression, located.file, located.source, located.sources);
  if (reading.kind !== 'values') return { accessProblem: { line, expression, cause: reading.kind } };
  const access = HTTP_ACCESSES.find((known) => reading.values.length === 1 && known === reading.values[0]);
  return access === undefined ? { accessProblem: { line, expression, cause: 'unknown' } } : { access };
}

/** The expression a field of the object holds at its first level, whatever the objects written in its other fields hold. */
function fieldExpression(inside: string, field: string): string | undefined {
  return objectEntries(blankEveryComment(inside)).get(field);
}

/**
 * The segment after `domains/` (`…/domains/notifications/actions.ts` → `notifications`). Absent outside a `domains/`
 * folder: the action then falls back on its namespace domain, or reads as undeclared.
 */
export function domainOfPath(filePath: string): string | undefined {
  // Either separator: the path is absolute, and on Windows `\` — the action lost its domain there.
  const parts = filePath.split(/[\\/]/);
  const at = parts.indexOf('domains');
  return at >= 0 ? parts[at + 1] : undefined;
}

/**
 * The route an http entry declares, `route: { method, path }`. A route held by a name is not followed, and the
 * action stays "without a declared route".
 */
function declaredRoutesIn(http: string): Partial<HttpRoute>[] {
  const route = objectField(http, 'route');
  return route === undefined ? [] : [routeOf(route)];
}

function routeOf(declaration: string): Partial<HttpRoute> {
  const method = literalField(declaration, 'method')?.toUpperCase();
  const path = literalField(declaration, 'path');
  return { ...(method === undefined ? {} : { method }), ...(path === undefined ? {} : { path }) };
}

/** How a step names the trigger it plays: in plain, by a placeholder of its phrase, or by what the analysis cannot read. */
export type TriggerWritten =
  | { readonly kind: 'named'; readonly name: string }
  | { readonly kind: 'placeholder'; readonly name: string }
  | { readonly kind: 'unread'; readonly expression: string };

/** The trigger a step body plays, `useCase.by(…)` right inside its `.performs(`; undefined without `.by`. */
export function triggerChosenIn(body: string): TriggerWritten | undefined {
  const by = new RegExp(String.raw`\.performs\s*\(\s*${IDENT}\s*\.by\s*\(`, 'u').exec(body);
  if (by === null) return undefined;
  const written = parenthesisedAt(body, by.index + by[0].length - 1)?.trim();
  if (written === undefined) return undefined;
  const expression = written.replace(/\s+as\s+[\p{L}\p{N}_$.]+$/u, '');
  const literal = /^(['"`])([^'"`]*)\1$/u.exec(expression);
  if (literal?.[2] !== undefined) return { kind: 'named', name: literal[2] };
  if (new RegExp(String.raw`^${IDENT}$`, 'u').test(expression)) return { kind: 'placeholder', name: expression };
  return { kind: 'unread', expression: written };
}

/** The trigger each `.via('<way>', …)` body plays, by its way. */
export function wayTriggersIn(body: string): Readonly<Record<string, TriggerWritten>> {
  const ways = waysWrittenIn(body);
  const triggers: Record<string, TriggerWritten> = {};
  ways.forEach((way, index) => {
    const segment = body.slice(way.index ?? 0, ways[index + 1]?.index ?? body.length);
    const trigger = way[2] === undefined ? undefined : triggerChosenIn(segment);
    if (trigger !== undefined) triggers[way[2]!] = trigger;
  });
  return triggers;
}

/** Each `.via('<way>', …)` of a step body, its way in the second group, where it is written as its index. */
export function waysWrittenIn(body: string): RegExpExecArray[] {
  return [...body.matchAll(/\.via\s*\(\s*(['"`])([^'"`]*)\1/gu)];
}

/** What a parenthesis holds, from its opening to the one that closes it. */
function parenthesisedAt(content: string, opening: number): string | undefined {
  let depth = 0;
  for (let index = opening; index < content.length; index += 1) {
    const char = content[index]!;
    if (char === "'" || char === '"' || char === '`') {
      index = skipString(content, index);
      continue;
    }
    if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) {
      depth -= 1;
      if (depth === 0) return content.slice(opening + 1, index);
    }
  }
  return undefined;
}

/**
 * Only `actor.performs(anAction, …)` is recognised. The group form (`actor.shipments.book.exec(…)`) would
 * need the local name resolved to its constant: feasible, not done, and the analysis says nothing rather than guess.
 */
export function actionPerformedIn(body: string): string | undefined {
  return new RegExp(String.raw`\.performs\s*\(\s*(${IDENT})`, 'u').exec(body)?.[1];
}

/** The parameters an exec is written with, each as its source says it; undefined when the entry writes no exec inline. */
export function parametersOfExec(body: string): string[] | undefined {
  const opening = /\bexec\s*:\s*(?:async\s*)?\(/u.exec(body);
  const written = opening === null ? undefined : callArguments(body, opening.index + opening[0].length - 1);
  if (opening === null || written === undefined) return undefined;
  // An exec in parentheses opens on another parenthesis than that of its parameters: unread rather than misread.
  const afterParameters = body.slice(opening.index + opening[0].length + written.length + 1);
  return /^\s*(?::[^=]*)?=>/u.test(afterParameters) ? splitParameters(written) : undefined;
}

/** The names a parameter binds in the body of its function: its own, or those its pattern destructures; never a name of its type. */
export function namesBoundBy(parameter: string): string[] {
  const written = parameter.trim();
  const pattern = written.startsWith('{') ? balanced(written, 0) : undefined;
  return (pattern ?? new RegExp(String.raw`^${IDENT}`, 'u').exec(written)?.[0] ?? '').match(new RegExp(IDENT, 'gu')) ?? [];
}

/** Depth-aware: a comma in a generic (`Map<A, B>`) or an object default must not split a parameter. */
export function splitParameters(list: string): string[] {
  const params: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i += 1) {
    const char = list[i];
    if (char === '<' || char === '(' || char === '{' || char === '[') depth += 1;
    // The `>` of an arrow closes nothing: `now: () => Date, id` holds two parameters.
    else if ((char === '>' && list[i - 1] !== '=') || char === ')' || char === '}' || char === ']') depth -= 1;
    else if (char === ',' && depth === 0) {
      params.push(list.slice(start, i));
      start = i + 1;
    }
  }
  params.push(list.slice(start));
  return params.filter((param) => param.trim().length > 0);
}

/** Balanced braces, strings skipped. */
export function balanced(content: string, opening: number): string | undefined {
  let depth = 0;

  for (let i = opening; i < content.length; i += 1) {
    const char = content[i];

    if (char === '\\') {
      i += 1;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      i = skipString(content, i);
      continue;
    }
    if (char === '{') depth += 1;
    if (char === '}') {
      depth -= 1;
      if (depth === 0) return content.slice(opening + 1, i);
    }
  }

  return undefined;
}

function skipString(content: string, from: number): number {
  const quote = content[from];

  for (let i = from + 1; i < content.length; i += 1) {
    if (content[i] === '\\') {
      i += 1;
      continue;
    }
    if (content[i] === quote) return i;
  }
  return content.length;
}
