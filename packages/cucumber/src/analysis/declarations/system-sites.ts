import { balanced, IDENT } from './actions';
import { blankComments, callArguments, lineAt, objectEntries } from '../sources/source-text';
import { splitTopLevel } from '../sources/constant-values';
import { declaredSystemKey } from './system-identity';

/** A system a step can name, and where an editor leads from its name. */
export interface SystemSite {
  readonly variable: string;
  /** The `Systems.<Kind>` it is built from: `SqlDatabase`, `ExternalApi`… */
  readonly kind: string;
  readonly canonicalName?: string;
  /** The tables, collections and keys it declares: `tables.orders`. */
  readonly parts?: readonly string[];
  /** Those of its tables and collections known to be declared without a key: their rows are created or removed only. */
  readonly keylessParts?: readonly string[];
  /** Those of its tables and collections declared with a `where`: nothing is inserted through them. */
  readonly slicedParts?: readonly string[];
  /** The operations of an external API. */
  readonly operations?: readonly string[];
  /** The family an observable written by hand says it belongs to (lib 105): `message`. */
  readonly family?: string;
  readonly file: string;
  /** 0-based, the line of its variable. */
  readonly line: number;
}

/** What the options of `Systems.<Kind>.with(…)` or `.create(…)` declare. */
interface DeclaredOptions {
  readonly canonicalName?: string;
  readonly parts?: readonly string[];
  readonly keylessParts?: readonly string[];
  readonly slicedParts?: readonly string[];
  readonly operations?: readonly string[];
}

interface SystemClass extends DeclaredOptions {
  readonly className: string;
  readonly kind?: string;
  readonly parent?: string;
  readonly family?: string;
}

interface SystemInstance extends DeclaredOptions {
  readonly variable: string;
  readonly className?: string;
  readonly kind?: string;
  readonly file: string;
  readonly line: number;
}

/** What one file declares: classes resolve across files, so a file alone says too little. */
export interface SystemDeclarations {
  readonly classes: readonly SystemClass[];
  readonly instances: readonly SystemInstance[];
}

const KIND = String.raw`Systems\.(${IDENT})`;
const PART_CONTAINERS = ['tables', 'collections', 'keys', 'stores', 'topics', 'messages'];
const ROW_CONTAINERS = ['tables', 'collections'];
const FACTORY_CALL = /^(?:table|collection)\b/;
const STRING_LITERAL = /^(['"`]).*\1$/s;
const KEY_ENTRY = /^(?:key|['"]key['"])\s*(?::|$)/;
// A spread or a computed name may bring the key without writing it.
const MAY_HOLD_A_KEY = /^(?:\.\.\.|\[)/;
const OBSERVABLE = /Observable$/;
const CLASS_OF_KIND = new RegExp(String.raw`\bclass\s+(${IDENT})\s+extends\s+${KIND}(?:\.with\s*\()?`, 'gu');
const CLASS_OF_CLASS = new RegExp(String.raw`\bclass\s+(${IDENT})\s+extends\s+(${IDENT})\s*(?:<[^{]*>\s*)?(?:\{|implements\b)`, 'gu');
const CREATED_FROM_KIND = new RegExp(String.raw`(?:const|let|var)\s+(${IDENT})\s*=\s*${KIND}\.create\s*\(`, 'gu');
const INSTANCE_OF_CLASS = new RegExp(String.raw`(?:const|let|var)\s+(${IDENT})\s*=\s*(?:new\s+(${IDENT})|(${IDENT})\.create)\s*\(`, 'gu');

export function readSystemDeclarations(file: string, source: string): SystemDeclarations {
  const content = blankComments(source);
  const classes: SystemClass[] = [
    ...[...content.matchAll(CLASS_OF_KIND)].map((match) => ({ className: match[1] ?? '', kind: match[2] ?? '', ...declaredOptionsAt(content, match) })),
    ...[...content.matchAll(CLASS_OF_CLASS)].map((match) => classOfClass(content, match)),
  ];
  const instances: SystemInstance[] = [
    ...[...content.matchAll(CREATED_FROM_KIND)].map((match) => ({ variable: match[1] ?? '', kind: match[2] ?? '', ...declaredOptionsAt(content, match), file, line: lineAt(content, match.index) - 1 })),
    ...[...content.matchAll(INSTANCE_OF_CLASS)].map((match) => ({ variable: match[1] ?? '', className: match[2] ?? match[3] ?? '', file, line: lineAt(content, match.index) - 1 })),
  ];
  return { classes, instances };
}

/** Only the instances whose class climbs to a `Systems.<Kind>` are systems; the rest are plain objects. */
export function resolveSystemSites(declarations: readonly SystemDeclarations[]): SystemSite[] {
  const classes = new Map(declarations.flatMap((declared) => declared.classes).map((declared) => [declared.className, declared]));
  return declarations
    .flatMap((declared) => declared.instances)
    .flatMap((instance): SystemSite[] => {
      const resolved = instance.kind === undefined ? climb(classes, instance.className) : instance;
      if (resolved?.kind === undefined) return [];
      const canonicalName = instance.canonicalName ?? resolved.canonicalName;
      const parts = instance.parts ?? resolved.parts;
      const keylessParts = instance.parts === undefined ? resolved.keylessParts : instance.keylessParts;
      const slicedParts = instance.parts === undefined ? resolved.slicedParts : instance.slicedParts;
      const operations = instance.operations ?? resolved.operations;
      const family = 'family' in resolved ? resolved.family : undefined;
      return [
        {
          variable: instance.variable,
          kind: resolved.kind,
          ...(canonicalName === undefined ? {} : { canonicalName }),
          ...(parts === undefined ? {} : { parts }),
          ...(keylessParts === undefined ? {} : { keylessParts }),
          ...(slicedParts === undefined ? {} : { slicedParts }),
          ...(operations === undefined ? {} : { operations }),
          ...(family === undefined ? {} : { family }),
          file: instance.file,
          line: instance.line,
        },
      ];
    });
}

type Inherited = DeclaredOptions & { readonly family?: string };

/** Up the chain of classes to a kind: what a class declares nearer the instance prevails. */
function climb(classes: ReadonlyMap<string, SystemClass>, className: string | undefined): (Inherited & { kind?: string }) | undefined {
  let found: Inherited = {};
  for (let current = className === undefined ? undefined : classes.get(className), depth = 0; current !== undefined && depth < 10; depth++) {
    found = { ...inheritedFrom(current), ...found };
    if (current.kind !== undefined) return { kind: current.kind, ...found };
    current = current.parent === undefined ? undefined : classes.get(current.parent);
  }
  return undefined;
}

function inheritedFrom({ canonicalName, parts, keylessParts, slicedParts, operations, family }: SystemClass): Inherited {
  return {
    ...(canonicalName === undefined ? {} : { canonicalName }),
    ...(parts === undefined ? {} : { parts }),
    ...(keylessParts === undefined ? {} : { keylessParts }),
    ...(slicedParts === undefined ? {} : { slicedParts }),
    ...(operations === undefined ? {} : { operations }),
    ...(family === undefined ? {} : { family }),
  };
}

/** A class extending another: a library observable (`JournalObservable`…) is watched like a system, its family read in its body. */
function classOfClass(content: string, match: RegExpMatchArray): SystemClass {
  const className = match[1] ?? '';
  const parent = match[2] ?? '';
  if (!OBSERVABLE.test(parent)) return { className, parent };
  const body = balanced(content, content.indexOf('{', match.index ?? 0)) ?? '';
  const family = /\bsemanticFamily\s*=\s*['"]([\p{L}]+)['"]/u.exec(body)?.[1];
  return { className, kind: 'Observable', ...(family === undefined ? {} : { family }) };
}

function declaredOptionsAt(content: string, match: RegExpMatchArray): DeclaredOptions {
  const end = (match.index ?? 0) + match[0].length;
  if (content[end - 1] !== '(') return {};
  const options = balanced(content, content.indexOf('{', end));
  if (options === undefined) return {};
  const canonicalName = declaredSystemKey(withoutNestedObjects(options));
  const entries = objectEntries(options);
  const parts = PART_CONTAINERS.flatMap((container) => keysOf(entries.get(container)).map((key) => `${container}.${key}`));
  const keylessParts = ROW_CONTAINERS.flatMap((container) => keylessEntriesOf(entries.get(container)).map((key) => `${container}.${key}`));
  const slicedParts = ROW_CONTAINERS.flatMap((container) => slicedEntriesOf(entries.get(container)).map((key) => `${container}.${key}`));
  const operations = keysOf(entries.get('operations'));
  return {
    ...(canonicalName === undefined ? {} : { canonicalName }),
    ...(parts.length === 0 ? {} : { parts }),
    ...(keylessParts.length === 0 ? {} : { keylessParts }),
    ...(slicedParts.length === 0 ? {} : { slicedParts }),
    ...(operations.length === 0 ? {} : { operations }),
  };
}

/** The entries declared with a `where`, by a factory or written as a plain object. */
function slicedEntriesOf(value: string | undefined): string[] {
  return entryKeysWhere(value, declaredWithFilter);
}

/** The entries a `table(name)` or `collection(name)` declares without a key; one written another way may hold one. */
function keylessEntriesOf(value: string | undefined): string[] {
  return entryKeysWhere(value, declaredWithoutKey);
}

function entryKeysWhere(value: string | undefined, isKept: (declared: string) => boolean): string[] {
  if (value === undefined || !value.startsWith('{')) return [];
  return [...objectEntries(value.slice(1, -1))].filter(([, declared]) => isKept(declared)).map(([key]) => key);
}

// Read among the options alone: a column may be named `where`.
function declaredWithFilter(declared: string): boolean {
  const options = declared.startsWith('{') ? declared : factoryArguments(declared)?.[1];
  return options !== undefined && options.startsWith('{') && objectEntries(options.slice(1, -1)).has('where');
}

function declaredWithoutKey(declared: string): boolean {
  const [name, options, ...rest] = factoryArguments(declared) ?? [];
  if (name === undefined || !STRING_LITERAL.test(name) || rest.length > 0) return false;
  if (options === undefined) return true;
  return options.startsWith('{') && !splitTopLevel(options.slice(1, -1)).some((entry) => KEY_ENTRY.test(entry) || MAY_HOLD_A_KEY.test(entry));
}

/** What a `table(…)` or `collection(…)` call is given, or nothing when this is no such call. */
function factoryArguments(declared: string): string[] | undefined {
  const factory = FACTORY_CALL.exec(declared);
  if (factory === null) return undefined;
  const opening = afterTypeArguments(declared, factory[0].length);
  const inside = declared[opening] === '(' ? callArguments(declared, opening) : undefined;
  return inside === undefined ? undefined : splitTopLevel(inside);
}

/** Where the call's parenthesis stands, past the type arguments `<Row>` it may carry. */
export function afterTypeArguments(text: string, from: number): number {
  let index = from;
  while (text[index] === ' ') index += 1;
  if (text[index] !== '<') return index;
  for (let depth = 0; index < text.length; index += 1) {
    if (text[index] === '<') depth += 1;
    else if (text[index] === '>' && text[index - 1] !== '=' && --depth === 0) return afterTypeArguments(text, index + 1);
  }
  return index;
}

function keysOf(value: string | undefined): string[] {
  if (value === undefined || !value.startsWith('{')) return [];
  return [...objectEntries(value.slice(1, -1)).keys()];
}

/** An object literal's own entries only: a nested operation keyed `name` must not pass for the system's. */
function withoutNestedObjects(objectBody: string): string {
  let flattened = objectBody;
  while (/\{[^{}]*\}/.test(flattened)) flattened = flattened.replace(/\{[^{}]*\}/g, '');
  return flattened;
}
