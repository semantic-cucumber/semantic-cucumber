import { EXPECTED_RULE, type ExpectedRuleWords } from '@semantic-cucumber/system/internal';

/** `now` and `just now` stand for the moment the application writes during the When; any other instant for itself. */
export type InstantKind = 'relative' | 'now';

/**
 * A moment a scenario names (`8 days ago`, `in 2 hours`, `just now`), taken from its clock. A Date, so that a seed and
 * every driver write it as one; a check reads it within a second, since a column often keeps whole seconds only.
 * Its fields are private: `util.inspect` and `isDeepStrictEqual` would otherwise show them beside the date.
 */
export class Instant extends Date {
  readonly #written: string;
  readonly #kind: InstantKind;

  constructor(time: number, written: string, kind: InstantKind) {
    super(time);
    this.#written = written;
    this.#kind = kind;
  }

  get written(): string {
    return this.#written;
  }

  get kind(): InstantKind {
    return this.#kind;
  }

  /** How a message shows it: its words, and the date they name unless it is now, whose date the When decides. */
  get description(): string {
    return describedAs(this.#written, this);
  }

  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return this.description;
  }

  /** @internal On the prototype: a driver writes an instant as any date, and a date compares by its moment alone. */
  get [EXPECTED_RULE](): ExpectedRuleWords {
    return wordsOf(this.#written);
  }

  orLater(): InstantBound {
    return new InstantBound(this, 'later');
  }

  orEarlier(): InstantBound {
    return new InstantBound(this, 'earlier');
  }
}

/** The instants from one on, or up to it: a rule, not a value, so it is never a Date a driver could write. */
export class InstantBound {
  constructor(
    readonly instant: Instant,
    readonly side: 'later' | 'earlier',
  ) {}

  get written(): string {
    return `${this.instant.written} or ${this.side}`;
  }

  /** @internal */
  get [EXPECTED_RULE](): ExpectedRuleWords {
    return wordsOf(this.written);
  }

  get description(): string {
    return describedAs(this.written, this.instant);
  }

  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return this.description;
  }
}

// A date under a sensitive name is masked like any value: an instant stays one, whoever wrote it.
function wordsOf(written: string): ExpectedRuleWords {
  return { written, nature: 'an instant of the scenario', mockLimit: 'never within a second', verifiedInThen: 'the date', carriesWrittenValues: true };
}

// The date of now is the one the When writes, unknown when the scenario wrote the words.
function describedAs(written: string, instant: Instant): string {
  return instant.kind === 'now' ? written : `${written} (${instant.toISOString()})`;
}

export type InstantExpectation = Instant | InstantBound;

export function isInstantExpectation(value: unknown): value is InstantExpectation {
  return value instanceof Instant || value instanceof InstantBound;
}
