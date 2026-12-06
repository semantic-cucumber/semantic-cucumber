/** The facts the current model added to the reference, and those it no longer holds. */
export interface FactDiff {
  readonly appeared: readonly string[];
  readonly disappeared: readonly string[];
}

export function diffFacts(reference: readonly string[], current: readonly string[]): FactDiff {
  const before = new Set(reference);
  const after = new Set(current);
  return {
    appeared: current.filter((fact) => !before.has(fact)),
    disappeared: reference.filter((fact) => !after.has(fact)),
  };
}

export function isEmptyDiff(diff: FactDiff): boolean {
  return diff.appeared.length === 0 && diff.disappeared.length === 0;
}

/**
 * The diff, by section then by subject: a changed fact reads as a `-` and a `+` side by side, under the
 * action or the scenario it is about.
 */
export function describeDiff(diff: FactDiff): string[] {
  const changes = [
    ...diff.disappeared.map((fact) => ({ sign: '-', ...partsOf(fact) })),
    ...diff.appeared.map((fact) => ({ sign: '+', ...partsOf(fact) })),
  ];
  const lines: string[] = [];
  for (const section of distinct(changes.map((change) => change.section)).sort()) {
    lines.push(section);
    const inSection = changes.filter((change) => change.section === section);
    for (const subject of distinct(inSection.map((change) => change.subject)).sort()) {
      lines.push(`  ${subject}`);
      for (const change of inSection.filter((one) => one.subject === subject)) lines.push(`    ${change.sign} ${change.detail}`);
    }
  }
  return lines;
}

const SUBJECT_END = ' · ';

function partsOf(fact: string): { section: string; subject: string; detail: string } {
  const sectionEnd = fact.indexOf(' ');
  const subjectEnd = fact.indexOf(SUBJECT_END);
  if (sectionEnd === -1 || subjectEnd === -1) return { section: fact, subject: '', detail: '' };
  return {
    section: fact.slice(0, sectionEnd),
    subject: fact.slice(sectionEnd + 1, subjectEnd),
    detail: fact.slice(subjectEnd + SUBJECT_END.length),
  };
}

function distinct(values: readonly string[]): string[] {
  return [...new Set(values)];
}
