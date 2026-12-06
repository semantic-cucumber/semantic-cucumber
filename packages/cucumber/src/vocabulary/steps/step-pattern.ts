export type StepPattern = string | RegExp;

/** Lets a malformed call go unrecorded, so Cucumber raises its own error, more precise than ours. */
export function isStepPattern(value: unknown): value is StepPattern {
  return typeof value === 'string' || value instanceof RegExp;
}

/**
 * Two distinct `RegExp` with the same source are the same expression to Cucumber; the prefix keeps a string and a
 * regular expression of the same text apart.
 */
export function stepPatternKey(pattern: StepPattern): string {
  return typeof pattern === 'string' ? `string:${pattern}` : `regexp:${pattern.source}`;
}
