import {
  EXPECTED_RULE,
  type ExpectedRuleWords,
} from "@semantic-cucumber/system/internal";
import { Instant } from "../time/instant";
import { instantExpectationMet, zonedInstantOf } from "../time/instant-match";
import type { TimeReference } from "../time/scenario-timeline";

export abstract class ValueConstraint {
  protected constructor(
    readonly description: string,
    private readonly carriesWrittenValues = false,
  ) {}

  /** @internal */
  abstract isMetBy(actual: unknown, reference: TimeReference): boolean;

  /** @internal What a failure says of the value read before writing it, when the value alone would not show the fault. */
  measureOf(_actual: unknown): string {
    return "";
  }

  /** @internal Laid for system, which keeps it whole in a published message and refuses it in a mock. */
  get [EXPECTED_RULE](): ExpectedRuleWords {
    return {
      written: this.description,
      nature: "a constraint of a Then",
      mockLimit: "never by a constraint of ValueIs other than oneOf",
      verifiedInThen: "it",
      carriesWrittenValues: this.carriesWrittenValues,
      ...(this.mockAlternatives === undefined ? {} : { mockAlternatives: this.mockAlternatives }),
    };
  }

  protected get mockAlternatives(): readonly Choice[] | undefined {
    return undefined;
  }

  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return this.description;
  }
}

// Each kind names itself: a structural type would let a bound of numbers stand where a date is read.
export class PresentConstraint extends ValueConstraint {
  readonly kind = "present";

  constructor() {
    super("ValueIs.present()");
  }

  /** @internal */
  isMetBy(actual: unknown): boolean {
    return actual !== undefined && actual !== null;
  }
}

export class AbsentConstraint extends ValueConstraint {
  readonly kind = "absent";

  constructor() {
    super("ValueIs.absent()");
  }

  /** @internal A field the object does not carry reaches the rule as undefined, as `{ field: undefined }` reads it. */
  isMetBy(actual: unknown): boolean {
    return actual === undefined;
  }
}

export class NullConstraint extends ValueConstraint {
  readonly kind = "null";

  constructor() {
    super("ValueIs.null()");
  }

  /** @internal */
  isMetBy(actual: unknown): boolean {
    return actual === null;
  }
}

export type PresenceConstraint = PresentConstraint | AbsentConstraint | NullConstraint;

type Numeric = number | bigint;

export class NumberConstraint extends ValueConstraint {
  readonly kind = "number";
  readonly #accepts: (actual: Numeric) => boolean;

  /** @internal */
  constructor(description: string, accepts: (actual: Numeric) => boolean) {
    super(description);
    this.#accepts = accepts;
  }

  /** @internal A bigint is a number a driver reads exactly. A text holding a number is no number, and is never converted. */
  isMetBy(actual: unknown): boolean {
    return (typeof actual === "number" || typeof actual === "bigint") && this.#accepts(actual);
  }
}

type NumberComparison = "greaterThan" | "lessThan" | "atLeast" | "atMost";

function numberCompared(comparison: NumberComparison, bound: number): NumberConstraint {
  numberRefusedIfNaN(bound, comparison);
  const accepts: Record<NumberComparison, (actual: Numeric) => boolean> = {
    greaterThan: (actual) => actual > bound,
    lessThan: (actual) => actual < bound,
    atLeast: (actual) => actual >= bound,
    atMost: (actual) => actual <= bound,
  };
  return new NumberConstraint(`ValueIs.${comparison}(${bound})`, accepts[comparison]);
}

function numbersBetween(low: number, high: number): NumberConstraint {
  numberRefusedIfNaN(low, "between");
  numberRefusedIfNaN(high, "between");
  if (low > high) throw boundsRefused(String(low), String(high));
  return new NumberConstraint(`ValueIs.between(${low}, ${high})`, (actual) => actual >= low && actual <= high);
}

// An instant of the scenario keeps its second of margin on either side, whether the bound includes it or not.
interface DateBound {
  readonly limit: Date;
  readonly inclusive: boolean;
}

export class DateConstraint extends ValueConstraint {
  readonly kind = "date";
  readonly #lower: DateBound | undefined;
  readonly #upper: DateBound | undefined;

  /** @internal */
  constructor(description: string, lower: DateBound | undefined, upper: DateBound | undefined) {
    super(description, true);
    this.#lower = lower;
    this.#upper = upper;
  }

  /** @internal An instant of the scenario keeps the second of margin of its bound: a lower one is `orLater`, an upper one `orEarlier`. */
  isMetBy(actual: unknown, reference: TimeReference): boolean {
    return boundMet(this.#lower, "lower", actual, reference) && boundMet(this.#upper, "upper", actual, reference);
  }
}

function dateCompared(side: "after" | "before", limit: Date): DateConstraint {
  dateRefusedIfInvalid(limit, side);
  const bound = { limit, inclusive: false };
  return new DateConstraint(`ValueIs.${side}(${writtenDate(limit)})`, side === "after" ? bound : undefined, side === "before" ? bound : undefined);
}

function datesBetween(low: Date, high: Date): DateConstraint {
  dateRefusedIfInvalid(low, "between");
  dateRefusedIfInvalid(high, "between");
  if (isFixedDate(low) && isFixedDate(high) && low.getTime() > high.getTime()) throw boundsRefused(writtenDate(low), writtenDate(high));
  return new DateConstraint(`ValueIs.between(${writtenDate(low)}, ${writtenDate(high)})`, { limit: low, inclusive: true }, { limit: high, inclusive: true });
}

// An instant of the scenario is placed only as the step runs: the order of two bounds is known for fixed dates alone.
function isFixedDate(limit: Date): boolean {
  return !(limit instanceof Instant);
}

function dateRefusedIfInvalid(limit: Date, name: string): void {
  if (Number.isNaN(limit.getTime())) throw new Error(`ValueIs.${name} was given an invalid date, which no date read can be compared to.`);
}

function boundMet(bound: DateBound | undefined, side: "lower" | "upper", actual: unknown, reference: TimeReference): boolean {
  if (bound === undefined) return true;
  if (bound.limit instanceof Instant)
    return instantExpectationMet(side === "lower" ? bound.limit.orLater() : bound.limit.orEarlier(), actual, reference);
  const observed = zonedInstantOf(actual);
  if (observed === undefined) return false;
  const gap = side === "lower" ? observed.getTime() - bound.limit.getTime() : bound.limit.getTime() - observed.getTime();
  return bound.inclusive ? gap >= 0 : gap > 0;
}

function writtenDate(limit: Date): string {
  return limit instanceof Instant ? limit.description : limit.toISOString();
}

function boundsRefused(low: string, high: string): Error {
  return new Error(`ValueIs.between was given ${low} above ${high}, which no value read lies between.`);
}

export class LengthConstraint extends ValueConstraint {
  readonly kind = "length";
  readonly #length: number;

  /** @internal */
  constructor(length: number) {
    super(`ValueIs.ofLength(${length})`);
    this.#length = length;
  }

  /** @internal A text has a length too, and is no list: it is never met. */
  isMetBy(actual: unknown): boolean {
    return Array.isArray(actual) && actual.length === this.#length;
  }

  /** @internal */
  override measureOf(actual: unknown): string {
    return Array.isArray(actual) ? `a list of ${actual.length}: ` : "";
  }
}

function listOfLength(length: number): LengthConstraint {
  if (!Number.isInteger(length) || length < 0) throw new Error(`ValueIs.ofLength was given ${length}, which is the length of no list.`);
  return new LengthConstraint(length);
}

type Choice = string | number | boolean;

abstract class ChoicesConstraint<Value extends Choice> extends ValueConstraint {
  protected readonly choices: readonly Value[];

  protected constructor(name: "oneOf" | "noneOf", values: readonly Value[]) {
    super(`ValueIs.${name}(${writtenChoices(values, name)})`, true);
    this.choices = values;
  }

  // Read by no one: a private field is published without its type, and the values are what tells a choice of texts from one of numbers.
  get values(): readonly Value[] {
    return this.choices;
  }
}

export class OneOfConstraint<Value extends Choice> extends ChoicesConstraint<Value> {
  readonly kind = "oneOf";

  constructor(values: readonly Value[]) {
    super("oneOf", values);
  }

  protected override get mockAlternatives(): readonly Choice[] {
    return this.choices;
  }

  /** @internal */
  isMetBy(actual: unknown): boolean {
    return this.choices.some((value) => value === actual);
  }
}

export class NoneOfConstraint<Value extends Choice> extends ChoicesConstraint<Value> {
  readonly kind = "noneOf";

  constructor(values: readonly Value[]) {
    super("noneOf", values);
  }

  /** @internal An absent field, null, NaN or an object is no value the author could have forbidden: it would pass for one allowed. */
  isMetBy(actual: unknown): boolean {
    return isChoice(actual) && !Number.isNaN(actual) && !this.choices.some((value) => value === actual);
  }
}

function isChoice(value: unknown): value is Choice {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function writtenChoices(values: readonly Choice[], name: string): string {
  return values.map((value) => (typeof value === "number" ? String(numberRefusedIfNaN(value, name)) : JSON.stringify(value))).join(", ");
}

// NaN equals nothing: a bound or a choice of it would never be met, and say nothing.
function numberRefusedIfNaN(value: number, written: string): number {
  if (Number.isNaN(value))
    throw new Error(
      `ValueIs.${written} was given NaN, which no value read equals or is compared to.`,
    );
  return value;
}

export function isValueConstraint(value: unknown): value is ValueConstraint {
  return value instanceof ValueConstraint;
}

function between(low: number, high: number): NumberConstraint;
function between(low: Date, high: Date): DateConstraint;
function between(low: number | Date, high: number | Date): NumberConstraint | DateConstraint {
  if (typeof low === "number" && typeof high === "number") return numbersBetween(low, high);
  if (low instanceof Date && high instanceof Date) return datesBetween(low, high);
  throw new Error("ValueIs.between takes two numbers or two dates, which no other value read lies between.");
}

/** Constraints written in place of an expected value, when the exact one is unknown. */
export const ValueIs = {
  /** Any value: neither an absent field, nor `undefined`, nor `null`. An empty text is present. */
  present: (): PresentConstraint => new PresentConstraint(),
  /** A field the object does not carry, or `undefined`. A field read `null` is not absent. */
  absent: (): AbsentConstraint => new AbsentConstraint(),
  /** A field the object carries, read `null`. */
  null: (): NullConstraint => new NullConstraint(),
  /** A number strictly above the bound. */
  greaterThan: (bound: number): NumberConstraint => numberCompared("greaterThan", bound),
  /** A number strictly below the bound. */
  lessThan: (bound: number): NumberConstraint => numberCompared("lessThan", bound),
  /** A number equal to the bound or above it. */
  atLeast: (bound: number): NumberConstraint => numberCompared("atLeast", bound),
  /** A number equal to the bound or below it. */
  atMost: (bound: number): NumberConstraint => numberCompared("atMost", bound),
  /** Between two numbers or two dates, both included. An instant of the scenario keeps its second of margin. */
  between,
  /** Strictly after a date the author wrote, and from an instant of the scenario on, as `instant.orLater()`. */
  after: (limit: Date): DateConstraint => dateCompared("after", limit),
  /** Strictly before a date the author wrote, and up to an instant of the scenario, as `instant.orEarlier()`. */
  before: (limit: Date): DateConstraint => dateCompared("before", limit),
  /** One of these texts, numbers or booleans. */
  oneOf: <Value extends Choice>(
    first: Value,
    ...others: readonly Value[]
  ): OneOfConstraint<Value> => new OneOfConstraint([first, ...others]),
  /** A list of exactly this many elements. A text is no list. */
  ofLength: (length: number): LengthConstraint => listOfLength(length),
  /** None of these texts, numbers or booleans. An absent field or `null` does not meet it. */
  noneOf: <Value extends Choice>(
    first: Value,
    ...others: readonly Value[]
  ): NoneOfConstraint<Value> => new NoneOfConstraint([first, ...others]),
};
