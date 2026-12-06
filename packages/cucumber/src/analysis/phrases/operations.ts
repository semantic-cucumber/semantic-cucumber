/**
 * Links an identifier a sentence writes (`inventory.reserveStock`) to its declaration, so the analysis can answer
 * « which acts write to a third party » without running. Conservative text reading, as `readActions`: the kind
 * (`Operation.command` / `Operation.query`) and the system's keys are both literal in the source.
 */

import { balanced, IDENT } from '../declarations/actions';
import { blankComments, literalField } from '../sources/source-text';
import { canonicalSystemKey, systemIdentityOf } from '../declarations/system-identity';
import type { SystemFamily } from '../declarations/families';
import { mountAddress } from '@semantic-cucumber/system/internal';
import type { DeclaredRoute } from '../../vocabulary/route-overlaps';

/** A command writes to a third party, a query reads. */
export type OperationKind = 'command' | 'query';

export interface OperationRoute {
  readonly method: string;
  readonly path: string;
  /** Its `match` names a body, which tells its calls from another operation's on the same route. */
  readonly distinguishedByBody?: true;
}

export interface OperationDeclarationInfo {
  /** The constant's name, the only link to the binding that uses it. */
  readonly name: string;
  readonly description: string;
  readonly kind: OperationKind;
  /** `match: { method, path }`, when written in plain. */
  readonly route?: OperationRoute;
}

/**
 * `variable` is the name the sentences use (`inventory`); `system` is the canonical key the run emits, `backend:name`
 * or `name` alone; `backend` and `view` split it to group a backend's views.
 */
export interface OperationBinding {
  readonly variable: string;
  readonly system: string;
  /** The physical dependency (`inventory`), when declared. */
  readonly backend?: string;
  /** The declared `name` without the backend (`reservations`). */
  readonly view: string;
  /** Sentence key (`reserveStock`) → declared constant (`reserveTheStockOfAnOrder`). */
  readonly operations: Readonly<Record<string, string>>;
}

export interface ResolvedOperation {
  readonly system: string;
  /** The sentence key: `reserveStock`. */
  readonly operation: string;
  /** The declared constant: `reserveTheStockOfAnOrder`. */
  readonly declaration: string;
  /** « Reserve the stock of an order ». */
  readonly description: string;
  readonly kind: OperationKind;
}

/** A computed description is not recognised: what cannot be read is not guessed. */
export function readOperations(source: string): OperationDeclarationInfo[] {
  const content = blankComments(source);
  // Corpora often declare the path by a constant (`path: RESERVATIONS_PATH`), and that path links the OTel endpoint to the
  // declared system in the sequence diagram.
  const consts = readStringConstants(content);
  const calls = new RegExp(
    String.raw`(?:const|let|var)\s+(${IDENT})\s*=\s*Operation\.(command|query)\s*\(\s*\{`,
    'gu',
  );
  const found: OperationDeclarationInfo[] = [];

  let call: RegExpExecArray | null;
  while ((call = calls.exec(content)) !== null) {
    const name = call[1];
    const method = call[2];
    const body = balanced(content, calls.lastIndex - 1);
    if (name === undefined || method === undefined || body === undefined) continue;

    const description = literalField(body, 'description');
    if (description === undefined) continue;

    const route = readRoute(body, consts);
    found.push({
      name,
      description,
      kind: method === 'query' ? 'query' : 'command',
      ...(route === undefined ? {} : { route }),
    });
  }

  for (const { owner, key, method, body } of inlineOperations(content)) {
    const description = literalField(body, 'description');
    if (description === undefined) continue;
    const route = readRoute(body, consts);
    found.push({
      name: inlineOperationName(owner, key),
      description,
      kind: method === 'query' ? 'query' : 'command',
      ...(route === undefined ? {} : { route }),
    });
  }

  return found;
}

/**
 * The name an operation declared in place takes (`carrier.findParcel`): owner and key, so two
 * systems may both declare a `find`. The dot keeps it apart from any constant's name.
 */
function inlineOperationName(owner: string, key: string): string {
  return `${owner}.${key}`;
}

/** The operations a system declares in place, `operations: { key: Operation.query({ … }) }` — the form the docs teach. */
function inlineOperations(content: string): { owner: string; key: string; method: string; body: string }[] {
  const found: { owner: string; key: string; method: string; body: string }[] = [];
  for (const { owner, declaration } of systemDeclarations(content)) {
    const map = operationMapOf(declaration);
    if (map === undefined) continue;
    for (const entry of topLevelEntries(map)) {
      const inline = new RegExp(String.raw`^\s*(${IDENT})\s*:\s*Operation\.(command|query)\s*\(\s*\{`, 'u').exec(entry);
      if (inline === null || inline[1] === undefined || inline[2] === undefined) continue;
      const body = balanced(entry, inline[0].length - 1);
      if (body !== undefined) found.push({ owner, key: inline[1], method: inline[2], body });
    }
  }
  return found;
}

/** Each system declaration of a source, with the name its in-place operations are filed under. */
function systemDeclarations(content: string): { owner: string; declaration: string }[] {
  const found: { owner: string; declaration: string }[] = [];
  for (const pattern of [DECLARED_BY_CREATE, DECLARED_BY_WITH]) {
    const opening = new RegExp(pattern, 'gu');
    let match: RegExpExecArray | null;
    while ((match = opening.exec(content)) !== null) {
      const declaration = balanced(content, opening.lastIndex - 1);
      if (match[1] !== undefined && declaration !== undefined) found.push({ owner: match[1], declaration });
    }
  }
  return found;
}

/** The body of a declaration's `operations: { … }` map. */
function operationMapOf(declaration: string): string | undefined {
  const opening = /\boperations\s*:\s*\{/u.exec(declaration);
  return opening === null ? undefined : balanced(declaration, opening.index + opening[0].length - 1);
}

/** The entries of an object literal's body, split on its own commas only — not those of nested calls or strings. */
function topLevelEntries(body: string): string[] {
  const entries: string[] = [];
  let depth = 0;
  let start = 0;
  let quote: string | undefined;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (quote !== undefined) {
      if (char === '\\') index += 1;
      else if (char === quote) quote = undefined;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') quote = char;
    else if (char === '{' || char === '(' || char === '[') depth += 1;
    else if (char === '}' || char === ')' || char === ']') depth -= 1;
    else if (char === ',' && depth === 0) {
      entries.push(body.slice(start, index));
      start = index + 1;
    }
  }
  entries.push(body.slice(start));
  return entries.filter((entry) => entry.trim().length > 0);
}

/** In any key order. A computed route stays silent: the endpoint inventory shows only what it can prove. */
function readRoute(body: string, consts: ReadonlyMap<string, string>): OperationRoute | undefined {
  const at = /\bmatch\s*:\s*\{/.exec(body);
  if (at === null) return undefined;

  const block = balanced(body, at.index + at[0].length - 1);
  if (block === undefined) return undefined;

  const method = readField(block, 'method', consts);
  const path = readField(block, 'path', consts);
  if (method === undefined || path === undefined) return undefined;
  return /\bbody\s*:/.test(block) ? { method, path, distinguishedByBody: true } : { method, path };
}

// Built outside a template so the backtick does not mix with `String.raw` syntax.
const QUOTE = "['\"`]";
const NOT_QUOTE = "[^'\"`]+";

/**
 * A literal, or the value of a simple string constant it names; never a concatenation or a template: the inventory
 * shows only what it can prove.
 */
function readField(
  block: string,
  field: string,
  consts: ReadonlyMap<string, string>,
): string | undefined {
  const literal = new RegExp(`\\b${field}\\s*:\\s*${QUOTE}(${NOT_QUOTE})${QUOTE}`, 'u').exec(block)?.[1];
  if (literal !== undefined) return literal;
  const identifier = new RegExp(`\\b${field}\\s*:\\s*(${IDENT})\\b`, 'u').exec(block)?.[1];
  return identifier === undefined ? undefined : consts.get(identifier);
}

/** `const X = '…'`, to resolve routes. */
function readStringConstants(content: string): Map<string, string> {
  const consts = new Map<string, string>();
  const decl = new RegExp(`(?:const|let|var)\\s+(${IDENT})\\s*=\\s*${QUOTE}(${NOT_QUOTE})${QUOTE}`, 'gu');
  let match: RegExpExecArray | null;
  while ((match = decl.exec(content)) !== null) {
    if (match[1] !== undefined && match[2] !== undefined) consts.set(match[1], match[2]);
  }
  return consts;
}

/**
 * The opening of a system declaration: `Systems.ExternalAPI.create({` or, for a subclass,
 * `Systems.Mailbox.with({` (the bare class names `ExternalApiSystem`, `MailboxSystem` too).
 * The capture stops on the brace of the `{ name, operations }` object, read by `balanced`.
 */
const SYSTEM_BASE = String.raw`(?:Systems\.${IDENT}|${IDENT}System)`;
const DECLARED_BY_CREATE = String.raw`(?:const|let|var)\s+(${IDENT})\s*=\s*${SYSTEM_BASE}\.create\s*\(\s*\{`;
const DECLARED_BY_WITH = String.raw`\bclass\s+(${IDENT})\s+extends\s+${SYSTEM_BASE}\.with\s*\(\s*\{`;

/** The identity and operation map of a `{ name, backend?, operations: { … } }` object. */
function readSystemDeclaration(
  declaration: string,
  owner: string,
): { identity: { name: string; backend?: string }; operations: Record<string, string> } | undefined {
  const opening = /\boperations\s*:\s*\{/u.exec(declaration);
  if (opening === null) return undefined;
  const map = balanced(declaration, opening.index + opening[0].length - 1);
  if (map === undefined) return undefined;

  // The operation map is cut out first: an operation keyed `name` must not pass for the system's.
  const config = declaration.slice(0, opening.index) + declaration.slice(opening.index + opening[0].length + map.length + 1);
  const identity = systemIdentityOf(config);
  return identity === undefined ? undefined : { identity, operations: readOperationMap(map, owner) };
}

function bindingIdentity(identity: {
  name: string;
  backend?: string;
}): { system: string; backend?: string; view: string } {
  return identity.backend === undefined
    ? { system: identity.name, view: identity.name }
    : { system: canonicalSystemKey(identity), backend: identity.backend, view: identity.name };
}

/**
 * The bindings that make a sentence's `inventory.reserveStock` resolvable without running: the
 * variable, its system and, for each key, the declaration constant it binds.
 *
 * Two forms, the two ways of declaring a system: `const x = Systems.ExternalAPI.create({ name,
 * operations })`, and `class X extends Systems.Mailbox.with({ name, operations }) { … }` whose
 * instance is bound by `const x = X.create()`.
 */
export function readOperationBindings(source: string): OperationBinding[] {
  const content = blankComments(source);
  const found: OperationBinding[] = [];

  const created = new RegExp(DECLARED_BY_CREATE, 'gu');
  let call: RegExpExecArray | null;
  while ((call = created.exec(content)) !== null) {
    const variable = call[1];
    const body = balanced(content, created.lastIndex - 1);
    const declared = body === undefined || variable === undefined ? undefined : readSystemDeclaration(body, variable);
    if (variable === undefined || declared === undefined) continue;
    found.push({ variable, ...bindingIdentity(declared.identity), operations: declared.operations });
  }

  const classes = new Map<string, NonNullable<ReturnType<typeof readSystemDeclaration>>>();
  const withs = new RegExp(DECLARED_BY_WITH, 'gu');
  let cls: RegExpExecArray | null;
  while ((cls = withs.exec(content)) !== null) {
    const className = cls[1];
    const body = balanced(content, withs.lastIndex - 1);
    const declared = body === undefined || className === undefined ? undefined : readSystemDeclaration(body, className);
    if (className !== undefined && declared !== undefined) classes.set(className, declared);
  }

  const instances = new RegExp(String.raw`(?:const|let|var)\s+(${IDENT})\s*=\s*(${IDENT})\.create\s*\(`, 'gu');
  let inst: RegExpExecArray | null;
  while ((inst = instances.exec(content)) !== null) {
    const variable = inst[1];
    const declared = inst[2] === undefined ? undefined : classes.get(inst[2]);
    if (variable !== undefined && declared !== undefined) {
      found.push({ variable, ...bindingIdentity(declared.identity), operations: declared.operations });
    }
  }

  return found;
}

/**
 * `observes` is the identifier the sentence writes (`inventory.reserveStock`). A system slice
 * (`shippingDb.tables.shipment.created`) has more than two segments and is not an outgoing operation:
 * `undefined`.
 */
export function resolveObservedOperation(
  observes: string,
  operations: readonly OperationDeclarationInfo[],
  bindings: readonly OperationBinding[],
): ResolvedOperation | undefined {
  const segments = observes.split('.');
  if (segments.length !== 2) return undefined;

  const [variable, key] = segments;
  const binding = bindings.find((candidate) => candidate.variable === variable);
  const declaration = binding?.operations[key ?? ''];
  if (binding === undefined || declaration === undefined) return undefined;

  const declared = operations.find((candidate) => candidate.name === declaration);
  if (declared === undefined) return undefined;

  return {
    system: binding.system,
    operation: key ?? '',
    declaration,
    description: declared.description,
    kind: declared.kind,
  };
}

export interface ApiEndpoint {
  /** The runtime key (`catalog:products:readProduct`) that joins mocks and payloads. */
  readonly key: string;
  /** The sentence key (`readProduct`). */
  readonly operation: string;
  readonly description: string;
  readonly kind: OperationKind;
  readonly method?: string;
  readonly path?: string;
}

export interface ApiSystem {
  /** The canonical key (`inventory:reservations`), joined at runtime. */
  readonly system: string;
  /** The physical dependency (`inventory`), when declared: the grouping key. */
  readonly backend?: string;
  /** The declared name (`reservations`), the label of an entry under its backend. */
  readonly view: string;
  /** The name the sentences use (`inventory`). */
  readonly variable: string;
  readonly family: string;
  readonly endpoints: readonly ApiEndpoint[];
}

/** Each operation of an external API with a readable route, under its system and the backend that holds its URL. */
export function declaredRoutes(
  operations: readonly OperationDeclarationInfo[],
  bindings: readonly OperationBinding[],
  mountPoints: Readonly<Record<string, string>> = {},
): DeclaredRoute[] {
  const routeByName = new Map(operations.flatMap((operation) => (operation.route === undefined ? [] : [[operation.name, operation.route] as const])));
  return bindings.flatMap((binding) =>
    Object.entries(binding.operations).flatMap(([operation, declaration]) => {
      const route = routeByName.get(declaration);
      if (route === undefined) return [];
      const backend = binding.backend ?? binding.system;
      return [
        {
          system: binding.system,
          backend,
          operation,
          variable: binding.variable,
          method: route.method,
          path: route.path,
          distinguishedByBody: route.distinguishedByBody === true,
          address: mountAddress(mountPoints[backend]),
        },
      ];
    }),
  );
}

/**
 * What the corpus can mock, by system: the static side of the « APIs » view, mocked values coming from the run. An
 * operation without a readable route stays listed: the inventory does not hide what it half knows.
 */
export function buildApiInventory(
  operations: readonly OperationDeclarationInfo[],
  bindings: readonly OperationBinding[],
  families: readonly SystemFamily[] = [],
): ApiSystem[] {
  const bySystem = new Map<
    string,
    { variable: string; backend?: string; view: string; endpoints: Map<string, ApiEndpoint> }
  >();

  for (const binding of bindings) {
    const bucket =
      bySystem.get(binding.system) ??
      ({ variable: binding.variable, view: binding.view, endpoints: new Map() } as {
        variable: string;
        backend?: string;
        view: string;
        endpoints: Map<string, ApiEndpoint>;
      });
    if (binding.backend !== undefined) bucket.backend = binding.backend;
    bySystem.set(binding.system, bucket);

    for (const [operation, declaration] of Object.entries(binding.operations)) {
      const declared = operations.find((candidate) => candidate.name === declaration);
      if (declared === undefined) continue;

      bucket.endpoints.set(`${binding.system}:${operation}`, {
        key: `${binding.system}:${operation}`,
        operation,
        description: declared.description,
        kind: declared.kind,
        ...(declared.route === undefined ? {} : { method: declared.route.method, path: declared.route.path }),
      });
    }
  }

  return [...bySystem.entries()]
    .map(([system, { variable, backend, view, endpoints }]) => ({
      system,
      ...(backend === undefined ? {} : { backend }),
      view,
      variable,
      family: families.find((candidate) => candidate.system === system)?.family ?? 'partner',
      endpoints: [...endpoints.values()].sort((a, b) => a.operation.localeCompare(b.operation)),
    }))
    .filter((entry) => entry.endpoints.length > 0)
    .sort((a, b) => a.system.localeCompare(b.system));
}

/**
 * `{ reserveStock: reserveTheStockOfAnOrder }` or the shorthand `{ reserveStock }`. Values are identifiers without nesting, so
 * splitting on commas is enough.
 */
function readOperationMap(body: string, owner: string): Record<string, string> {
  const map: Record<string, string> = {};
  const isIdent = new RegExp(String.raw`^${IDENT}$`, 'u');
  const inline = new RegExp(String.raw`^(${IDENT})\s*:\s*Operation\.(?:command|query)\s*\(`, 'u');

  for (const entry of topLevelEntries(body)) {
    const declaredInPlace = inline.exec(entry.trim())?.[1];
    if (declaredInPlace !== undefined) {
      map[declaredInPlace] = inlineOperationName(owner, declaredInPlace);
      continue;
    }

    const [left, right] = entry.split(':').map((part) => part.trim());
    const key = (left ?? '').replace(/\s.*$/, '');
    const declaration = (right ?? left ?? '').replace(/\s.*$/, '');

    if (isIdent.test(key) && isIdent.test(declaration)) map[key] = declaration;
  }

  return map;
}
