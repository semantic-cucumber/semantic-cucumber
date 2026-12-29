export interface ExpectedRuleWords {
  readonly written: string;
  readonly nature: string;
  readonly mockLimit: string;
  readonly verifiedInThen: string;
  /** Values the author wrote, which may be a secret: masked under a sensitive name like any value. */
  readonly carriesWrittenValues: boolean;
  /** The values a mock may match one of, given by the one rule a mock can hold. */
  readonly mockAlternatives?: readonly (string | number | boolean)[];
}

// Registered by name: a formatter Cucumber loads may hold a copy of the library of its own.
export const EXPECTED_RULE: unique symbol = Symbol.for('semantic-cucumber.expected-rule') as never;

/**
 * A field a Then expects that the library checks by a rule, not by its value. The library that compares lays the
 * mark: here it is only kept whole where a value would be masked, and refused where only what is written is compared.
 */
export interface ExpectedRule {
  readonly [EXPECTED_RULE]: ExpectedRuleWords;
}

export function isExpectedRule(value: unknown): value is ExpectedRule {
  return typeof value === 'object' && value !== null && EXPECTED_RULE in value;
}

export function expectedRuleHeldBy(value: unknown): ExpectedRuleWords | undefined {
  if (isExpectedRule(value)) return value[EXPECTED_RULE];
  if (typeof value !== 'object' || value === null || value instanceof Date) return undefined;
  for (const nested of Object.values(value)) {
    const found = expectedRuleHeldBy(nested);
    if (found !== undefined) return found;
  }
  return undefined;
}
