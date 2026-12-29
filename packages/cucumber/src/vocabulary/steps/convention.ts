/**
 * Parameter type names, read both at run time and statically. Named regex groups were tried and removed: readable
 * statically, they produced nothing at run time, so an `ActorPerforms` step received strings.
 */
export const SEMANTIC_GROUPS = [
  'actor',
  'actorName',
  'actorType',
  'verb',
  'action',
  'entity',
] as const;

export type SemanticGroup = (typeof SEMANTIC_GROUPS)[number];

/** A Cucumber Expression often splits an API call into verb and route: `verb` glues them back. */
export function composeAction(facts: SemanticFacts): string | undefined {
  const parts = [facts.verb, facts.action ? normaliseRoute(facts.action) : undefined];
  const joined = parts.filter(Boolean).join(' ');
  return joined === '' ? undefined : joined;
}

/**
 * `/v1/shipments/shipment-1?limit=2` becomes `/v1/shipments/:id`, or the matrix would count a row per id.
 * Display only: it groups, it asserts nothing.
 */
export function normaliseRoute(route: string): string {
  const [path] = route.split('?');

  return (path ?? route)
    .split('/')
    .map((segment) => (looksLikeIdentifier(segment) ? ':id' : segment))
    .join('/');
}

/** A segment with a digit, except a version like `v1`, which nobody considers variable. */
function looksLikeIdentifier(segment: string): boolean {
  if (/^v\d+$/.test(segment)) return false;
  return /\d/.test(segment);
}

export type SemanticFacts = Partial<Record<SemanticGroup, string>>;

/**
 * The keyword carries the narrative role, the operation the meaning. `State` applies to actors and entities alike.
 */
export const SEMANTIC_OPERATIONS = [
  'ActorIs',
  'ActorHasRoles',
  'ActorHasAccessToScope',
  'ResourceInScope',
  'ActorProperty',
  'ActorSignedIn',
  'ActorSignedOut',
  'ActorHasInvalidCredentials',
  'BrowserIs',
  'ActorPerforms',
  'ActorInteractsWithUI',
  'MessageReceived',
  'Result',
  'HttpStatus',
  'State',
  'Fact',
] as const;

export type SemanticOperation = (typeof SEMANTIC_OPERATIONS)[number];

export const ACTS_OF_AN_ACTOR: ReadonlySet<string> = new Set(['ActorPerforms', 'ActorInteractsWithUI'] satisfies SemanticOperation[]);

export function isActorsAct(operation: string | undefined): boolean {
  return operation !== undefined && ACTS_OF_AN_ACTOR.has(operation);
}

export type Keyword = 'Given' | 'When' | 'Then';

/**
 * The operations idiomatic under each keyword: a Given sets the scene, a When makes
 * something happen, a Then observes. A scene is
 * an established state, never a replayed action or event. Opening a cell later breaks nothing;
 * closing one would.
 */
export const OPERATIONS_BY_KEYWORD = {
  Given: [
    'ActorIs',
    'ActorHasRoles',
    'ActorHasAccessToScope',
    'ResourceInScope',
    'ActorProperty',
    'ActorSignedIn',
    'ActorSignedOut',
    'ActorHasInvalidCredentials',
    'BrowserIs',
    'State',
  ],
  When: ['ActorPerforms', 'ActorInteractsWithUI', 'MessageReceived'],
  Then: ['Result', 'HttpStatus', 'Fact'],
} as const satisfies Record<Keyword, readonly SemanticOperation[]>;

export type KeywordOperation<K extends Keyword> = (typeof OPERATIONS_BY_KEYWORD)[K][number];

// `Given.Fact` shares its word with `Then.Fact` and not its meaning: one establishes, the other observes. Everything
// downstream tells them apart by the operation alone, so the operation keeps its own name and only its spelling changes.
const WRITTEN_AS = { ActorIs: 'Actor', ActorProperty: 'ActorHasProperty', State: 'Fact' } as const satisfies Partial<Record<SemanticOperation, string>>;

export type RenamedOperation = keyof typeof WRITTEN_AS;

/** The name an operation is written under after its keyword: `Given.Fact` for `State`. */
export type WrittenName<O extends SemanticOperation> = O extends keyof typeof WRITTEN_AS ? (typeof WRITTEN_AS)[O] : O;

export function writtenNameOf<O extends SemanticOperation>(operation: O): WrittenName<O> {
  return ((WRITTEN_AS as Partial<Record<SemanticOperation, string>>)[operation] ?? operation) as WrittenName<O>;
}

/** The operation a name written after a keyword stands for: `Fact` is `State` after `Given`, itself after `Then`. */
export function operationWrittenAs(keyword: Keyword, name: string): SemanticOperation | undefined {
  const underKeyword = OPERATIONS_BY_KEYWORD[keyword].find((operation) => writtenNameOf(operation) === name);
  // Under a keyword that does not offer it, a name is the operation of that name before being the spelling of another.
  return underKeyword ?? SEMANTIC_OPERATIONS.find((operation) => operation === name && writtenNameOf(operation) === name) ?? SEMANTIC_OPERATIONS.find((operation) => writtenNameOf(operation) === name);
}

/** A placeholder as the analysis reads it, with its captured value. */
export interface ReadSlot {
  readonly name: string;
  readonly typeName?: string;
}

/** The facts carried by a placeholder's name: `{verb}`, `{action}`, `{entity}`. */
const FACTS_BY_NAME: readonly SemanticGroup[] = ['verb', 'action', 'entity'];

/**
 * A phrase's semantic facts. The actor is read by type — a placeholder holding an actor — and, among
 * several, the one that performs or makes the gesture: never guessed. The other facts are
 * read by the placeholder's name.
 */
export function extractFacts(
  slots: readonly ReadSlot[],
  values: readonly string[],
  isActorType: (typeName: string | undefined) => boolean,
  performer?: string,
): SemanticFacts {
  const facts: SemanticFacts = {};

  const actors = slots.flatMap((slot, index) => (isActorType(slot.typeName) ? [index] : []));
  const acting = actors.length === 1 ? actors[0] : actors.find((index) => slots[index]?.name === performer);
  if (acting !== undefined && values[acting] !== undefined) facts.actor = values[acting];

  slots.forEach((slot, index) => {
    const value = values[index];
    if (value === undefined) return;
    if (slot.typeName === 'actorName' || slot.typeName === 'actorType') facts[slot.typeName] = value;
    const named = FACTS_BY_NAME.find((group) => group === slot.name);
    if (named !== undefined) facts[named] = value;
  });

  return facts;
}
