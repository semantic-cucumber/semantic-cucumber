import type { Observable, ObservableForm, SemanticFamily } from './system';
import { BUILT_BY_SEMANTIC_CUCUMBER, isBuiltBySemanticCucumber } from './built-by-library';

/**
 * A map rather than a total: "inventory moved, it was `reserveStock`, three times" names the culprit. The `byLeaf` shape is
 * recognized by `countOf`: an unrecognized delta counts as a move, so a `none()` on a composite would always fail.
 */
export interface CompositeDelta {
  readonly byLeaf: Readonly<Record<string, unknown>>;
}

/**
 * The delta of a composite whose parts also read by their declared name — `delta.created` for a table,
 * `delta.reserveStock` for an external API. The phrase already names the system: the reader should not
 * rebuild a leaf's full name to read it.
 */
export type NamedPartsDelta<P> = CompositeDelta & {
  readonly [K in keyof P]: P[K] extends Observable<unknown, infer D> ? D : never;
};

/** A name that would hide the mechanism every reader of a composite delta relies on. */
const RESERVED_PART = 'byLeaf';

/**
 * Builds a composite delta whose parts are also reachable by name. Getters, not copies, and not
 * enumerable: the observation, the count and the report keep reading `byLeaf` alone, and a
 * `JSON.stringify` of the delta does not show each part twice.
 */
export function withNamedParts(byLeaf: Record<string, unknown>, parts: Readonly<Record<string, string>>): CompositeDelta {
  const delta: CompositeDelta = { byLeaf };
  for (const [part, leaf] of Object.entries(parts)) {
    Object.defineProperty(delta, part, { get: () => byLeaf[leaf], enumerable: false });
  }
  return delta;
}

export type CompositeMark = ReadonlyMap<string, unknown>;

/**
 * Lets a sentence speak of the whole: "inventory is never called" also covers an operation added tomorrow. Explicit, never
 * deduced: a composite nobody asked for would be watched in every scenario along with its leaves, the double count the
 * observation must then untangle.
 */
export class CompositeObservable implements Observable<CompositeMark, CompositeDelta> {
  declare readonly [BUILT_BY_SEMANTIC_CUCUMBER]: true;
  readonly leaves: readonly Observable<unknown, unknown>[];

  /**
   * `parts`: the declared name of each leaf, by which its delta also reads (`delta.reserveStock`).
   */
  constructor(
    readonly name: string,
    leaves: readonly Observable<unknown, unknown>[],
    private readonly parts: Readonly<Record<string, string>> = {},
  ) {
    const names = leaves.map((leaf) => leaf.name);
    const duplicate = names.find((leafName, index) => names.indexOf(leafName) !== index);
    if (duplicate !== undefined) throw sameName(name, duplicate);
    if (RESERVED_PART in parts) throw reservedPart(name);

    this.leaves = leaves;
    if (leaves.every(isBuiltBySemanticCucumber)) Object.defineProperty(this, BUILT_BY_SEMANTIC_CUCUMBER, { value: true });
  }

  /**
   * Deduced, never declared: a single state leaf costs a query, and declaring `journal` for convenience would query a
   * database before every scenario of the corpus.
   */
  get form(): ObservableForm {
    return this.leaves.every((leaf) => leaf.form === 'journal') ? 'journal' : 'state';
  }

  /** The family its leaves share; none when they differ, so that no single verb claims them all. */
  get semanticFamily(): SemanticFamily | undefined {
    const [first, ...others] = this.leaves.map((leaf) => leaf.semanticFamily);
    return first !== undefined && others.every((family) => family === first) ? first : undefined;
  }

  async mark(): Promise<CompositeMark> {
    const marks = new Map<string, unknown>();
    for (const leaf of this.leaves) marks.set(leaf.name, await leaf.mark());

    return marks;
  }

  async since(mark: CompositeMark): Promise<CompositeDelta> {
    const byLeaf: Record<string, unknown> = {};
    for (const leaf of this.leaves) {
      // A leaf without a mark was added after it was taken: better omitted than a delta computed from nothing.
      if (mark.has(leaf.name)) byLeaf[leaf.name] = await leaf.since(mark.get(leaf.name) as never);
    }

    return withNamedParts(byLeaf, this.parts);
  }

  /**
   * The same delta, each part read by `read`. Its parts are known here alone, so what reads a delta otherwise than
   * its leaves measured it, a call for a request, asks the composite for the delta that names them again.
   */
  deltaReadBy(delta: CompositeDelta, read: (part: unknown, leaf: Observable<unknown, unknown>) => unknown): CompositeDelta {
    const leafNamed = new Map(this.leaves.map((leaf) => [leaf.name, leaf]));
    const readParts = Object.entries(delta.byLeaf).map(([name, part]) => {
      const leaf = leafNamed.get(name);
      return [name, leaf === undefined ? part : read(part, leaf)];
    });
    return withNamedParts(Object.fromEntries(readParts) as Record<string, unknown>, this.parts);
  }

  restrictedTo(names: ReadonlySet<string>): CompositeObservable {
    return new CompositeObservable(
      this.name,
      this.leaves.filter((leaf) => names.has(leaf.name)),
      Object.fromEntries(Object.entries(this.parts).filter(([, leaf]) => names.has(leaf))),
    );
  }
}

/**
 * ```ts
 * Then.Fact('inventory is never called').not.requested(together('inventory', inventory.reserveStock, inventory.releaseStock), immediately());
 * ```
 */
export function together<L extends readonly Observable<unknown, unknown>[]>(name: string, ...leaves: L): CompositeObservable & SharedFamily<L> {
  return new CompositeObservable(name, leaves) as CompositeObservable & SharedFamily<L>;
}

/** The family its parts share, when the type knows it is one: a check of that family then compiles on the whole. */
type SharedFamily<L extends readonly unknown[]> = L[number] extends { readonly semanticFamily: infer F extends SemanticFamily }
  ? true extends IsUnion<F>
    ? unknown
    : { readonly semanticFamily: F }
  : unknown;

type IsUnion<T, U = T> = T extends unknown ? ([U] extends [T] ? false : true) : never;

export function isComposite(delta: unknown): delta is CompositeDelta {
  return (
    typeof delta === 'object' &&
    delta !== null &&
    typeof (delta as CompositeDelta).byLeaf === 'object' &&
    (delta as CompositeDelta).byLeaf !== null
  );
}

export function leavesOf(observable: Observable<unknown, unknown>): readonly Observable<unknown, unknown>[] {
  // A property rather than `instanceof`: the package boundary can hold two copies of a class.
  const leaves = (observable as Partial<CompositeObservable>).leaves;

  return Array.isArray(leaves) ? leaves : [];
}

/** Nested composites included. */
export function descendantsOf(
  observable: Observable<unknown, unknown>,
): readonly Observable<unknown, unknown>[] {
  return leavesOf(observable).flatMap((leaf) => [leaf, ...descendantsOf(leaf)]);
}

function reservedPart(composite: string): Error {
  return new Error(
    `"${composite}" names a part "${RESERVED_PART}": that name holds every part of the delta. Rename the operation.`,
  );
}

function sameName(composite: string, leaf: string): Error {
  return new Error(
    `"${composite}" combines two observables named "${leaf}". ` +
      'Names identify the parts of the delta: two homonyms would lose one of them.',
  );
}
