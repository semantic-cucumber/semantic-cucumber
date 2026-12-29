/**
 * A bare `JournalObservable` does not say whether it is an email, a bus or a socket, so the report could neither
 * iconify nor file it. The family comes from the base class extended (`class Mailbox extends MailboxSystem`), a link
 * readable in the text, not guessed. The table is closed and owned by the library: a new family is a class added here,
 * never a free string on the project side.
 */

import { balanced, IDENT, QUALIFIED_IDENT } from './actions';
import { readConstantValues, splitTopLevel } from '../sources/constant-values';
import type { ProjectSources } from '../sources/project-sources';
import { blankComments, callArguments, objectEntries } from '../sources/source-text';
import { declaredSystemKey } from './system-identity';

export interface FamilyInfo {
  readonly family: string;
  readonly label: string;
  readonly icon: string;
  /** A write to a third party (email, event); false for internal state (database, cache), kept out of outbound writes. */
  readonly outbound: boolean;
}

/** A base class without an entry here stays invisible to the views. */
const KNOWN_FAMILIES: Readonly<Record<string, FamilyInfo>> = {
  MailboxSystem: { family: 'mail', label: 'Mail', icon: '✉️', outbound: true },
  MessageBusSystem: { family: 'event', label: 'Message bus', icon: '📨', outbound: true },
  PushChannelSystem: { family: 'push', label: 'Real-time push', icon: '📡', outbound: true },
  // Rows or documents, a database is a database: the model changes what the view writes, never what is measured.
  SqlDatabaseSystem: { family: 'database', label: 'Database', icon: '🗄️', outbound: false },
  DocumentDatabaseSystem: { family: 'database', label: 'Database', icon: '🗄️', outbound: false },
  CacheSystem: { family: 'cache', label: 'Cache', icon: '🔑', outbound: false },
  BrowserStorageSystem: { family: 'storage', label: 'Browser storage', icon: '💾', outbound: false },
  BrowserDatabaseSystem: { family: 'storage', label: 'Browser storage', icon: '💾', outbound: false },
  // Without the namespace form (`extends Systems.SqlDatabase.with(…)`), a corpus that adopted `Systems.*` has no
  // classified system left.
  'Systems.Mailbox': { family: 'mail', label: 'Mail', icon: '✉️', outbound: true },
  'Systems.MessageBus': { family: 'event', label: 'Message bus', icon: '📨', outbound: true },
  'Systems.PushChannel': { family: 'push', label: 'Real-time push', icon: '📡', outbound: true },
  'Systems.SqlDatabase': { family: 'database', label: 'Database', icon: '🗄️', outbound: false },
  'Systems.DocumentDatabase': { family: 'database', label: 'Database', icon: '🗄️', outbound: false },
  'Systems.Cache': { family: 'cache', label: 'Cache', icon: '🔑', outbound: false },
  'Systems.BrowserStorage': { family: 'storage', label: 'Browser storage', icon: '💾', outbound: false },
  'Systems.BrowserDatabase': { family: 'storage', label: 'Browser storage', icon: '💾', outbound: false },
};

export function familyInfoOf(family: string): FamilyInfo | undefined {
  return Object.values(KNOWN_FAMILIES).find((info) => info.family === family);
}

/**
 * Provided by the library, not declared by the corpus. Without this entry,
 * `Then.Fact(…).holdsIn(Browser.route)` would fall back to an external API and a redirect would not count as a `ui`
 * output.
 */
export const BROWSER_ROUTE: SystemFamily = {
  variable: 'Browser.route',
  system: 'dom:route',
  family: 'ui',
  label: 'route',
  icon: '🖥️',
  outbound: false,
};

/** `localStorage`, provided by the library; same reason as `BROWSER_ROUTE`. */
export const BROWSER_LOCAL_STORAGE: SystemFamily = {
  variable: 'Browser.localStorage',
  system: 'dom:storage',
  family: 'ui',
  label: 'storage',
  icon: '🖥️',
  outbound: false,
};

/** `sessionStorage`, provided by the library; same reason as `BROWSER_ROUTE`. */
export const BROWSER_SESSION_STORAGE: SystemFamily = {
  variable: 'Browser.sessionStorage',
  system: 'dom:sessionStorage',
  family: 'ui',
  label: 'session storage',
  icon: '🖥️',
  outbound: false,
};

/** The session, provided by the library; same reason as `BROWSER_ROUTE`. */
export const BROWSER_COOKIES: SystemFamily = {
  variable: 'Browser.cookies',
  system: 'dom:cookies',
  family: 'ui',
  label: 'cookies',
  icon: '🖥️',
  outbound: false,
};

/** What the library reads of the browser itself, which no file of a project declares. */
export const BROWSER_STATE_FAMILIES: readonly SystemFamily[] = [BROWSER_ROUTE, BROWSER_LOCAL_STORAGE, BROWSER_SESSION_STORAGE, BROWSER_COOKIES];

export interface SystemFamily {
  /** The name the sentences use: `mailbox`. */
  readonly variable: string;
  /** Read from the class (`mail:outbox`), otherwise the variable. */
  readonly system: string;
  readonly family: string;
  readonly label: string;
  readonly icon: string;
  readonly outbound: boolean;
  /** Each slice of the view (a table or collection with a `where`) and the whole one it cuts, both by their key. */
  readonly slices?: Readonly<Record<string, string>>;
  /** The topics a bus view observes: the run names each of its journals `bus:<topic>`, never after the view. */
  readonly topics?: readonly string[];
  /** The subject of each message a push view declares, by its key: the run names each journal `<system>:<subject>`. */
  readonly messages?: Readonly<Record<string, string>>;
}

/** Where a source was read, so that a name written by a constant can be followed to its value. */
export interface SourceLocation {
  readonly file: string;
  readonly sources: ProjectSources;
}

/**
 * Two readings: the class extending a family's declaration (`class Mailbox extends Systems.Mailbox.with({ name, … })`)
 * or the view created from it (`Systems.Cache.create({ … })`), which give the family and the declared name; then the
 * exported instance (`const mailbox = Mailbox.create()`), which gives the name the sentence writes.
 */
export function readSystemFamilies(source: string, location?: SourceLocation): SystemFamily[] {
  const content = blankComments(source);
  const located = location === undefined ? undefined : { ...location, source };

  // A family's classes are those `with` builds: class name → family and canonical name.
  const classes = new Map<string, DeclaredFamily>();

  // `class Mailbox extends Systems.Mailbox.with({ backend: 'mail', name: 'outbox', … })`: the key is the declaration's.
  const declaredClass = new RegExp(
    String.raw`\bclass\s+(${IDENT})\s+extends\s+(${QUALIFIED_IDENT})\.with\s*\(\s*\{`,
    'gu',
  );
  let declared: RegExpExecArray | null;
  while ((declared = declaredClass.exec(content)) !== null) {
    const name = declared[1];
    const info = KNOWN_FAMILIES[declared[2] ?? ''];
    if (name === undefined || info === undefined) continue;

    const whole = balanced(content, declaredClass.lastIndex - 1) ?? '';
    // Keyed as the run keys it, `backend:name`: otherwise a declared system never meets its measures.
    const systemName = declaredSystemKey(withoutNestedObjects(whole));
    classes.set(name, { ...info, ...(systemName === undefined ? {} : { system: systemName }), ...declaredPartsOf(whole, located) });
  }

  // A view without behaviour, created straight from its family: `const products = Systems.DocumentDatabase.create({ name, … })`.
  const createdFromFamily = new RegExp(
    String.raw`(?:const|let|var)\s+(${IDENT})\s*=\s*(${QUALIFIED_IDENT})\.create\s*\(\s*\{`,
    'gu',
  );
  const found: SystemFamily[] = [];
  let created: RegExpExecArray | null;
  while ((created = createdFromFamily.exec(content)) !== null) {
    const variable = created[1];
    const info = KNOWN_FAMILIES[created[2] ?? ''];
    if (variable === undefined || info === undefined) continue;

    const whole = balanced(content, createdFromFamily.lastIndex - 1) ?? '';
    const system = declaredSystemKey(withoutNestedObjects(whole)) ?? variable;
    found.push({ variable, system, ...info, ...declaredPartsOf(whole, located) });
  }

  // Exported instances: `const mailbox = Mailbox.create(…)`. A source written before `new` stopped compiling, or run
  // untyped, still says `new Mailbox(…)`: it is read too, so its family is not lost from the report.
  const instance = new RegExp(
    String.raw`(?:const|let|var)\s+(${IDENT})\s*=\s*(?:new\s+)?(${IDENT})(?:\.create)?\s*\(`,
    'gu',
  );

  let inst: RegExpExecArray | null;
  while ((inst = instance.exec(content)) !== null) {
    const variable = inst[1];
    const className = inst[2] ?? '';
    const info: DeclaredFamily | undefined = classes.get(className) ?? KNOWN_FAMILIES[className];
    if (variable === undefined || info === undefined) continue;

    const { system, ...rest } = info;
    found.push({ variable, system: system ?? variable, ...rest });
  }

  return found;
}

type DeclaredParts = Pick<SystemFamily, 'slices' | 'topics' | 'messages'>;

type DeclaredFamily = FamilyInfo & { readonly system?: string } & DeclaredParts;

function declaredPartsOf(declaration: string, location: (SourceLocation & { readonly source: string }) | undefined): DeclaredParts {
  const slices = slicesOf(declaration);
  const topics = topicsOf(declaration, location);
  const messages = messagesOf(declaration, location);
  return {
    ...(slices === undefined ? {} : { slices }),
    ...(topics === undefined ? {} : { topics }),
    ...(messages === undefined ? {} : { messages }),
  };
}

/** The names `topics: { key: topic('name') }` declares; one written by a function call adds nothing, never guessed. */
function topicsOf(declaration: string, location: (SourceLocation & { readonly source: string }) | undefined): readonly string[] | undefined {
  const opening = /\btopics\s*:\s*\{/u.exec(declaration);
  if (opening === null) return undefined;
  const body = balanced(declaration, opening.index + opening[0].length - 1) ?? '';
  const call = /\btopic\b[^(]*\(/gu;
  const names: string[] = [];
  while (call.exec(body) !== null) {
    const [first] = splitTopLevel(callArguments(body, call.lastIndex - 1) ?? '');
    names.push(...namesWrittenBy(first?.trim() ?? '', location));
  }
  return names.length === 0 ? undefined : names;
}

/** The subjects `messages: { key: pushMessage('subject') }` declares; a key whose subject is not one known value is left out. */
function messagesOf(
  declaration: string,
  location: (SourceLocation & { readonly source: string }) | undefined,
): Readonly<Record<string, string>> | undefined {
  const opening = /\bmessages\s*:\s*\{/u.exec(declaration);
  if (opening === null) return undefined;
  const body = balanced(declaration, opening.index + opening[0].length - 1) ?? '';
  const subjects: Record<string, string> = {};
  for (const [key, value] of objectEntries(body)) {
    const call = /^pushMessage\b[^(]*\(/u.exec(value);
    if (call === null) continue;
    const [first] = splitTopLevel(callArguments(value, call[0].length - 1) ?? '');
    const names = namesWrittenBy(first?.trim() ?? '', location);
    if (names.length === 1 && names[0] !== undefined) subjects[key] = names[0];
  }
  return Object.keys(subjects).length === 0 ? undefined : subjects;
}

function namesWrittenBy(expression: string, location: (SourceLocation & { readonly source: string }) | undefined): readonly string[] {
  const literal = /^(['"\x60])([^'"\x60]+)\1$/u.exec(expression)?.[2];
  if (literal !== undefined) return [literal];
  if (location === undefined) return [];
  const reading = readConstantValues(expression, location.file, location.source, location.sources);
  return reading.kind === 'values' ? reading.values : [];
}

/**
 * The slices of a view, `awaitingLabel: table('shipments', { where })`, each with the key of the whole table it cuts
 * (`shipments: table('shipments')`): a check of the whole covers the slice. A slice of a table the view
 * does not declare whole is left out, nothing covering it.
 */
function slicesOf(declaration: string): Readonly<Record<string, string>> | undefined {
  const entry = new RegExp(String.raw`(${IDENT})\s*:\s*(?:table|collection)\b[^(]*\(`, 'gu');
  const wholes = new Map<string, string>();
  const cuts: Array<{ key: string; name: string }> = [];
  let found: RegExpExecArray | null;
  while ((found = entry.exec(declaration)) !== null) {
    const args = callArguments(declaration, entry.lastIndex - 1) ?? '';
    const name = /^\s*(['"\x60])([^'"\x60]+)\1/.exec(args)?.[2];
    if (found[1] === undefined || name === undefined) continue;
    if (/\bwhere\s*:/.test(args)) cuts.push({ key: found[1], name });
    else if (!wholes.has(name)) wholes.set(name, found[1]);
  }
  const slices = Object.fromEntries(cuts.flatMap(({ key, name }) => (wholes.has(name) ? [[key, wholes.get(name)!]] : [])));
  return Object.keys(slices).length === 0 ? undefined : slices;
}

/** An object literal's own entries only: a nested operation keyed `name` must not pass for the system's. */
function withoutNestedObjects(objectBody: string): string {
  let flattened = objectBody;
  while (/\{[^{}]*\}/.test(flattened)) flattened = flattened.replace(/\{[^{}]*\}/g, '');
  return flattened;
}
