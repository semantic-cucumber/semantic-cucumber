export type StepPattern = string | RegExp;

/**
 * Two distinct `RegExp` with the same source are the same expression to Cucumber; the prefix keeps a string and a
 * regular expression of the same text apart.
 */
export function stepPatternKey(pattern: StepPattern): string {
  return typeof pattern === 'string' ? `string:${pattern}` : `regexp:${pattern.source}`;
}
