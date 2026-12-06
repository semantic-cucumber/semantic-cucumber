import type { Report, Rewrite } from './assertion-calls';

export interface FileOutcome {
  readonly file: string;
  readonly changed: boolean;
  readonly rewrites: readonly Rewrite[];
  readonly reports: readonly Report[];
}

export function summaryOf(outcomes: readonly FileOutcome[], written: boolean): string {
  const changed = outcomes.filter((outcome) => outcome.changed);
  const left = outcomes.flatMap(({ file, reports }) => reports.map(({ line, reason }) => `${file}:${line}  ${reason}`));
  return [
    ...changed.map(({ file }) => `${written ? 'rewrote' : 'would rewrite'}  ${file}`),
    '',
    `${changed.length} file(s) ${written ? 'rewritten' : 'to rewrite'}.`,
    `Checks written: ${checksWrittenByVerb(outcomes) || 'none'}.`,
    '',
    `${left.length} assertion(s) left as they are:`,
    ...left,
  ].join('\n');
}

function checksWrittenByVerb(outcomes: readonly FileOutcome[]): string {
  const counts = new Map<string, number>();
  for (const { verb } of outcomes.flatMap((outcome) => outcome.rewrites)) counts.set(verb, (counts.get(verb) ?? 0) + 1);
  return [...counts].map(([verb, count]) => `${verb} ${count}`).join(', ');
}
