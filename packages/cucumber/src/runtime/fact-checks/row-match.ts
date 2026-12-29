import type { DateConstraint, LengthConstraint, NoneOfConstraint, NumberConstraint, OneOfConstraint, PresenceConstraint } from '../../vocabulary/expected-values/value-is';
import type { Instant, InstantExpectation } from '../../vocabulary/time/instant';
import { assertionEvidence } from './assertion-evidence';
import { assertContains } from './collection-checks';
import type { ExpectedTable } from '../front/expected-element';

export { ANY_CELL, cellMatches, NULL_CELL } from '../../vocabulary/table-cells/gherkin-cell';
export { type ExpectedRow, type ExpectedTable } from '../front/expected-element';

/**
 * What `should.contain` may expect of an element of type `T`: some of its fields, objects compared
 * recursively, arrays listing every element in any order, each a subset, leaves of their primitive type, a text or
 * an expression it matches.
 * An untyped observation accepts any record.
 */
export type Subset<T> = [T] extends [never]
  ? Readonly<Record<string, unknown>>
  : unknown extends T
    ? Readonly<Record<string, unknown>>
    : FieldSubset<T>;

// Below the top level, an untyped field accepts any expected value — it is not a record. Any field may be expected
// present, absent or null, a type of row often forgetting that a column is nullable; the other constraints of
// `ValueIs` only where their type is read.
type FieldSubset<T> = unknown extends T ? unknown : PresenceConstraint | TypedFieldSubset<T>;

type TypedFieldSubset<T> = T extends readonly (infer Element)[]
  ? readonly FieldSubset<Element>[] | LengthConstraint
  : T extends Date
    ? Date | InstantExpectation | DateConstraint
    : T extends object
      ? { readonly [K in keyof T]?: FieldSubset<T[K]> }
      : T extends string
        ? string | RegExp | InstantExpectation | DateConstraint | OneOfConstraint<string> | NoneOfConstraint<string>
        : T extends number
          ? number | NumberConstraint | OneOfConstraint<number> | NoneOfConstraint<number>
          : T extends bigint
            ? bigint | NumberConstraint
            : T extends boolean
              ? boolean | OneOfConstraint<boolean> | NoneOfConstraint<boolean>
              : Widened<T>;

// A leaf is widened to its primitive: the expected value usually comes from the phrase, a string
// that cannot be known at compile time to be one of a column's literal values.
export type Widened<T> = T extends string ? string : T extends number ? number : T extends boolean ? boolean : T;

/** What `should.equal` expects of an object of type `T`: every field it carries, leaves of their primitive type. */
export type Whole<T> = unknown extends T ? Readonly<Record<string, unknown>> : FieldWhole<T>;

type FieldWhole<T> = unknown extends T
  ? unknown
  : T extends readonly (infer Element)[]
    ? readonly FieldWhole<Element>[]
    : T extends Date
      ? Date | Instant
      : T extends object
        ? { readonly [K in keyof T]: FieldWhole<T[K]> }
        : T extends string
          ? string | Instant
          : Widened<T>;

/** What `contains` looks for: one element, or a list whose every element has its own observed one. */
export type Expected<T> = NoInfer<ElementOf<T> | readonly Subset<T>[] | ExpectedTable>;

// An observed element that is itself an array is looked for wrapped in a list, `[[…]]`: unwrapped, it would read as a list.
type ElementOf<T> = [T] extends [never] ? Subset<T> : [T] extends [readonly unknown[]] ? never : Subset<T>;

export type ObservedRow = Record<string, unknown>;

export interface Change {
  readonly before: ObservedRow;
  readonly after: ObservedRow;
}

/**
 * A marker checks nothing itself: the library adds one to what a verb was given, to say which check to make where no
 * callback was written. No step writes one, and an object of the same shape is no marker.
 */
export interface AssertMarker {
  readonly assertion: 'none' | 'hidden' | 'visible';
}

/** A marker of what is shown: an absence is not one, it is said by its verb. */
export interface PresenceMarker extends AssertMarker {
  readonly assertion: 'hidden' | 'visible';
}

export const NONE_MARKER: AssertMarker = { assertion: 'none' };

// The library's own: `.shown` asks for the element visible, `.not.shown` for it hidden, and no step writes either.
export const HIDDEN_MARKER: PresenceMarker = { assertion: 'hidden' };

export const VISIBLE_MARKER: PresenceMarker = { assertion: 'visible' };

const MARKERS: ReadonlySet<unknown> = new Set([NONE_MARKER, HIDDEN_MARKER, VISIBLE_MARKER]);

export function isAssertMarker(value: unknown): value is AssertMarker {
  return MARKERS.has(value);
}

/** What a verb written bare, or a notification the library waits for, asks of what was observed: something is there. */
export function refuseNothingObserved(observed: unknown): void {
  if (elementsOf(observed).length === 0) throw new Error('Expected at least one element, but the observed collection is empty.');
}

/** What the library compares itself, with no check written by a step: one observed element carries the expected one, kept as the proof. */
export function assertObservedCarries(observed: unknown, expected: unknown): void {
  assertionEvidence.report(observed, assertContains(elementsOf(observed), expected));
}

function elementsOf(observed: unknown): readonly unknown[] {
  if (observed === null || observed === undefined) return [];
  return Array.isArray(observed) ? observed : [observed];
}
