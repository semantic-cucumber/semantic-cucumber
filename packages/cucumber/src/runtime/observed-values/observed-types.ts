import type { Subset } from '../fact-checks/row-match';
import type { Kind, SingleKind } from '../front/elements/kinds';
import type { CheckedChecks, CheckedState, ChosenChecks, ChosenState, ManyChosenState, ManyChosenChecks, EnabledChecks, EnabledState, InvalidChecks, InvalidState } from './element-states';
import type { AbsenceCheck } from './kept-value';
import type { CollectionVocabulary, ObjectVocabulary, ValueVocabulary } from './vocabulary';

type HeldAsItIs = string | number | boolean | bigint | symbol | null | undefined | void | Date | RegExp | Uint8Array | ReadonlyMap<unknown, unknown> | ReadonlySet<unknown> | ((...taken: never[]) => unknown);

/** What a `Then` observed, as its callback reads it. A scalar or a date is only itself: it is verified on what holds it. */
export type Observed<Read> = 0 extends 1 & Read
  ? Read
  : Read extends HeldAsItIs
    ? Read
    : Read extends readonly (infer Element)[]
      ? ObservedCollection<Element>
      : Read extends object
        ? ObservedObject<Read>
        : Read;

// A class and an accessor, never built: TypeScript leaves the accessors of a class out of the type of a copy
// (`{ ...row }`), where the view is lost and `should` with it. Declared as a plain property, `should` would stay in
// the type of the copy and fail when read.
declare class Verifiable<Vocabulary> {
  private constructor();
  get should(): Vocabulary;
}

/**
 * What the library hands a callback whole, the result of a use case for instance: a value no view can show, a text
 * or a number, comes by what carries its checks.
 */
export type HandedOver<Read> = 0 extends 1 & Read ? Read : Observed<Exclude<Read, HeldAsItIs>> | CarriedValue<Extract<Read, HeldAsItIs>>;

/**
 * What a browser keeps under one name, as the callback reads it. Where nothing may be kept, the value expected there
 * is still what the type says, with the check of the absence: a value or nothing would leave `satisfy` alone to call.
 */
export type KeptValue<Read> = 0 extends 1 & Read ? Read : undefined extends Read ? HandedOver<Exclude<Read, undefined>> & Verifiable<AbsenceCheck> : HandedOver<Read>;

type CarriedValue<Value> = [Value] extends [never] ? never : Verifiable<ValueVocabulary<Value>>;

type ObservedObject<Read> = { readonly [Field in keyof Read]: Observed<Read[Field]> } & Verifiable<ObjectVocabulary<Read, ObservedObject<Read>>>;

/**
 * One element of a page, as the callback of a `.shown` reads it: its kind says which states it can be checked for, and
 * a reading given in place of the default one keeps only those it still reads.
 */
export type ObservedElement<Read, Nature extends Kind> = ObservedObject<Read> & Verifiable<StatesOf<Read, Nature>>;

type StatesOf<Read, Nature extends Kind> = ChecksOf<Nature, SingleKind, Read, EnabledState, EnabledChecks> &
  ChecksOf<Nature, Kind.TEXTBOX, Read, InvalidState, InvalidChecks> &
  ChecksOf<Nature, Kind.CHECKBOX, Read, CheckedState, CheckedChecks> &
  ChecksOf<Nature, Kind.RADIOGROUP, Read, ChosenState, ChosenChecks> &
  ChecksOf<Nature, Kind.DROPDOWN, Read, ChosenState, ChosenChecks> &
  ChecksOf<Nature, Kind.DROPDOWN, Read, ManyChosenState, ManyChosenChecks>;

type ChecksOf<Nature extends Kind, Having extends Kind, Read, State, Checks> = [Nature] extends [Having] ? (Read extends State ? Checks : unknown) : unknown;

/** A reading that is no object: a text, a number, a list. Its element has no checks of its own, and is read as a list. */
export type NoObjectRead = HeldAsItIs | readonly unknown[];

export type ObservedCollection<Element> = Collection<Observed<Element>, Element>;

// The methods come first: where an array has one of the same name, the first signature that fits is taken.
type Collection<Seen, Compared> = SelectionsAndComputations<Seen, Compared> & readonly Seen[];

interface SelectionsAndComputations<Seen, Compared> extends Verifiable<CollectionVocabulary<Compared, Seen>> {
  /** The elements carrying the expected values, compared as `contain` compares. */
  where(expected: Subset<Compared>): Collection<Seen, Compared>;
  filter(keeps: (element: Seen, index: number, all: readonly Seen[]) => unknown): Collection<Seen, Compared>;
  slice(start?: number, end?: number): Collection<Seen, Compared>;
  concat(...joined: readonly (Seen | readonly Seen[])[]): Collection<Seen, Compared>;
  // Declared here: a project compiled for a library older than ES2023 does not know these three.
  toSorted(compare?: (first: Seen, second: Seen) => number): Collection<Seen, Compared>;
  toReversed(): Collection<Seen, Compared>;
  findLast(finds: (element: Seen, index: number, all: readonly Seen[]) => unknown): Seen | undefined;
  /** A computation from what was observed: verified as such, and shown apart from an observation. */
  map<Computed>(computes: (element: Seen, index: number, all: readonly Seen[]) => Computed): Collection<Computed, Computed>;
  flatMap<Computed>(computes: (element: Seen, index: number, all: readonly Seen[]) => Computed | readonly Computed[]): Collection<Computed, Computed>;
}
