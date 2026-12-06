/**
 * To Cucumber, `Given`, `When` and `Then` are three aliases matched on text alone; keeping the role is what makes
 * keyword-aware matching and structural checks possible. Named after Cucumber's `PickleStepType`, so the role recorded
 * here and the one read at runtime match.
 */
export type NarrativeRole = 'context' | 'action' | 'outcome';

export const KEYWORD_OF: Record<NarrativeRole, 'Given' | 'When' | 'Then'> = {
  context: 'Given',
  action: 'When',
  outcome: 'Then',
};

/**
 * Gherkin already resolves `And` and `But` to the preceding keyword's type. `Unknown` is the generic `*`, which has no
 * narrative intent and so nothing to compare.
 */
export function narrativeRoleOf(pickleStepType: string | undefined): NarrativeRole | undefined {
  switch (pickleStepType) {
    case 'Context':
      return 'context';
    case 'Action':
      return 'action';
    case 'Outcome':
      return 'outcome';
    default:
      return undefined;
  }
}
