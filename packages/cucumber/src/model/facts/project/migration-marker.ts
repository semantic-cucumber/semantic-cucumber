import * as tagExpressions from '@cucumber/tag-expressions';

type Parse = (expression: string) => { evaluate(tags: string[]): boolean };

/**
 * Tells, from a scenario's tags, whether the stack's expression marks it as migrated — evaluated by
 * the report on each scenario, as Cucumber would have to filter it. Undefined outside `--all-scenarios`.
 */
export function migrationMarker(
  tags: string | undefined,
): ((scenarioTags: readonly string[]) => { readonly tags: string; readonly marked: boolean }) | undefined {
  if (tags === undefined || tags === '') return undefined;
  const expression = parserOf(tagExpressions)(tags);
  return (scenarioTags) => ({ tags, marked: expression.evaluate([...scenarioTags]) });
}

/**
 * The corpus resolves its own copy of the package: v6 exposes `parse` as a CommonJS default only,
 * later versions name it, and the CommonJS bundle wraps a default once more. Each shape leads to it.
 */
export function parserOf(module: unknown): Parse {
  let candidate = module;
  for (let depth = 0; depth < 3 && typeof candidate !== 'function'; depth += 1) {
    const exports = candidate as { readonly parse?: unknown; readonly default?: unknown } | null | undefined;
    candidate = exports?.parse ?? exports?.default;
  }
  if (typeof candidate !== 'function') throw new Error('@cucumber/tag-expressions exposes no parse function.');
  return candidate as Parse;
}
