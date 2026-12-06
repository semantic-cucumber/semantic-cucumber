import { readGherkinLines } from '../../../analysis/sources/gherkin-lines';
const USE_CASE_TAG = /(?:^|\s)@use-case:(\S+)/;
const TAG_OR_COMMENT = /^\s*[@#]/;

/** The use case a scenario's `@use-case` tag names, its own tags before those of its feature. */
export function taggedUseCaseAt(text: string, scenarioStart: number): string | undefined {
  const lines = text.split('\n');
  const feature = readGherkinLines(text).findIndex((line) => line.kind === 'heading' && line.heading === 'feature');
  return taggedAbove(lines, scenarioStart) ?? (feature === -1 ? undefined : taggedAbove(lines, feature));
}

/** The tag in the tag lines right above a heading, the comments between them aside. */
function taggedAbove(lines: readonly string[], heading: number): string | undefined {
  for (let index = heading - 1; index >= 0 && TAG_OR_COMMENT.test(lines[index] ?? ''); index -= 1) {
    const named = USE_CASE_TAG.exec(lines[index] ?? '')?.[1];
    if (named !== undefined) return named;
  }
  return undefined;
}
