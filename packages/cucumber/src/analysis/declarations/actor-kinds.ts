import { balanced, IDENT } from './actions';
import { blankComments } from '../sources/source-text';

/**
 * Composed from two pieces of the source: the class gives the kind (`class Cleaner extends CronActor`), the
 * registration map (`initSemantics({ actors: { cleaner: … } })`) links the class to the type the sentences use. What
 * cannot be linked stays off the map, never forced: an actor not yet reclassified has no kind and the view shows it
 * apart.
 *
 * `anonymous` is a person, filed with humans by the report, but one that by construction presents no credentials
 *: its column exists from the analysis on, and the run confirms it by measurement.
 */
export type ActorKind = 'human' | 'anonymous' | 'system' | 'cron' | 'consumer' | 'webhook' | 'service';

/**
 * The library's bases, recognised by name since they are not in the analysed source. Triggers (`CronActor`…) come
 * before `SystemActor` in the inheritance chain, so `extends CronActor` concludes `cron`, never `system`.
 */
const BASE_KINDS: Readonly<Record<string, ActorKind>> = {
  HumanActor: 'human',
  AnonymousActor: 'anonymous',
  SystemActor: 'system',
  CronActor: 'cron',
  ConsumerActor: 'consumer',
  WebhookActor: 'webhook',
  ServiceActor: 'service',
  // Without the namespace form (`extends Actors.Human`), a corpus that adopted `Actors.*` has no classified actor left.
  'Actors.Human': 'human',
  'Actors.Anonymous': 'anonymous',
  'Actors.System': 'system',
  'Actors.Cron': 'cron',
  'Actors.Consumer': 'consumer',
  'Actors.Webhook': 'webhook',
  'Actors.Service': 'service',
};

export function readActorKinds(sources: readonly string[]): Map<string, ActorKind> {
  const base = new Map<string, string>();
  const typeToClass = new Map<string, string>();
  for (const source of sources) {
    for (const [cls, parent] of classExtends(source)) base.set(cls, parent);
    for (const [type, cls] of actorRegistrations(source)) typeToClass.set(type, cls);
  }

  // Up the whole chain: `ReminderClient extends BasicAuthClient extends SystemActor` gets its kind at the end.
  const kindOf = (cls: string, seen = new Set<string>()): ActorKind | undefined => {
    const known = BASE_KINDS[cls];
    if (known !== undefined) return known;
    if (seen.has(cls)) return undefined;
    seen.add(cls);
    const parent = base.get(cls);
    return parent === undefined ? undefined : kindOf(parent, seen);
  };

  const kinds = new Map<string, ActorKind>();
  for (const [type, cls] of typeToClass) {
    const kind = kindOf(cls);
    if (kind !== undefined) kinds.set(type, kind);
  }
  return kinds;
}

/**
 * The default roles (`roles = ['customer']`), given to scenarios that set no `ActorHasRoles`. Composed like the kinds,
 * and inherited from the base when a class declares none. No `roles` stays absent, never `['']`.
 */
export function readActorRoles(sources: readonly string[]): Map<string, readonly string[]> {
  const declared = new Map<string, readonly string[]>();
  const base = new Map<string, string>();
  const typeToClass = new Map<string, string>();
  for (const source of sources) {
    for (const [cls, roles] of classRoles(source)) declared.set(cls, roles);
    for (const [cls, parent] of classExtends(source)) base.set(cls, parent);
    for (const [type, cls] of actorRegistrations(source)) typeToClass.set(type, cls);
  }

  const rolesOf = (cls: string, seen = new Set<string>()): readonly string[] | undefined => {
    const own = declared.get(cls);
    if (own !== undefined) return own;
    if (seen.has(cls)) return undefined;
    seen.add(cls);
    const parent = base.get(cls);
    return parent === undefined ? undefined : rolesOf(parent, seen);
  };

  const roles = new Map<string, readonly string[]>();
  for (const [type, cls] of typeToClass) {
    const found = rolesOf(cls);
    if (found !== undefined) roles.set(type, found);
  }
  return roles;
}

/** `Customer` → `customer`: the class that declares an actor type, for the editor to open it from the type a sentence names. */
export function readActorTypeByClass(sources: readonly string[]): Map<string, string> {
  const byClass = new Map<string, string>();
  for (const source of sources) {
    for (const [type, cls] of actorRegistrations(source)) byClass.set(cls, type);
  }
  return byClass;
}

/**
 * `class X … { … roles = ['a', 'b'] … }` → [X, ['a','b']]. Searched in the class body only, so a neighbouring stub's
 * `customerRoles: [...]` is not taken for an actor default. Only a literal array of strings.
 */
function classRoles(source: string): [string, string[]][] {
  const content = blankComments(source);
  const header = new RegExp(String.raw`\bclass\s+(${IDENT})\s+extends\s+${IDENT}\s*\{`, 'gu');
  const found: [string, string[]][] = [];
  let match: RegExpExecArray | null;
  while ((match = header.exec(content)) !== null) {
    const cls = match[1];
    const body = balanced(content, header.lastIndex - 1);
    if (cls === undefined || body === undefined) continue;
    const array = /\broles\s*(?::[^=;]*)?=\s*\[([^\]]*)\]/.exec(body)?.[1];
    if (array === undefined) continue;
    const roles = [...array.matchAll(/(['"`])([^'"`]+)\1/g)].map((entry) => entry[2] ?? '');
    if (roles.length > 0) found.push([cls, roles]);
  }
  return found;
}

/** `class X extends Y` → [X, Y], any base. */
function classExtends(source: string): [string, string][] {
  const content = blankComments(source);
  // The parent may be dotted (`extends Actors.Human`): without the second segment, `Actors` alone was captured.
  const re = new RegExp(String.raw`\bclass\s+(${IDENT})\s+extends\s+(${IDENT}(?:\.${IDENT})?)`, 'gu');
  const found: [string, string][] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(content)) !== null) {
    if (match[1] !== undefined && match[2] !== undefined) found.push([match[1], match[2]]);
  }
  return found;
}

/** `{ customer: Customer, 'guest customer': GuestCustomer }` (`actors:` or `defineActors`) → [type, class], `default` included. */
function actorPairs(source: string): [string, string][] {
  const content = blankComments(source);
  const anchor = /\bactors\s*:\s*\{|\bdefineActors\s*\(\s*\{/g;
  // The value may be qualified: `visitor: Actors.Anonymous` has no corpus class.
  const pair = new RegExp(String.raw`('[^']+'|"[^"]+"|${IDENT})\s*:\s*(${IDENT}(?:\.${IDENT})?)`, 'gu');
  const found: [string, string][] = [];
  while (anchor.exec(content) !== null) {
    const body = balanced(content, anchor.lastIndex - 1);
    if (body === undefined) continue;
    for (const p of body.matchAll(pair)) {
      if (p[1] !== undefined && p[2] !== undefined) {
        found.push([p[1].replace(/^['"]|['"]$/g, ''), p[2]]);
      }
    }
  }
  return found;
}

/**
 * Without `default`: a reserved key for the class of the actor injected by default, never a type the
 * sentences name. Filing it among the types would invent a ghost.
 */
export function actorRegistrations(source: string): [string, string][] {
  return actorPairs(source).filter(([type]) => type !== 'default');
}
