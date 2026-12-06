import { KEYWORD_OF, type NarrativeRole } from '../vocabulary/steps/narrative-role';

export interface WrittenStep {
  readonly text: string;
  readonly line?: number;
  readonly role?: string;
  readonly keyword?: string;
}

/**
 * The keyword of each step as its feature writes it: every screen that shows a step shows this word, or the reader
 * comparing the report with the feature finds another text. A model that keeps no keyword (frozen before d15, or
 * written by hand) is told by the role, `And` after the same role, the Background and the scenario each starting anew.
 */
export function writtenKeywordsOf(steps: readonly WrittenStep[], scenarioLine: number | undefined): string[] {
  let previous: string | undefined;
  return steps.map((step) => {
    const part = scenarioLine !== undefined && step.line !== undefined && step.line < scenarioLine ? 'background' : 'scenario';
    const role = `${part}:${step.role}`;
    const word = step.keyword || (step.role && role === previous ? 'And' : keywordOfRole(step.role));
    previous = role;
    return word;
  });
}

/** The keyword a role stands for, where a step is quoted alone: `And the toast reads…` out of its script says nothing. */
export function keywordOfRole(role: string | undefined): string {
  return KEYWORD_OF[role as NarrativeRole] ?? '*';
}
