import path from 'node:path';
import type { MessageKey, Translator } from '../../../i18n';
import type { EditorProject } from '../workspace/editor-project';
import { readScenarioRunLines } from '../workspace/feature-steps';
import type { Intention, Position } from '../protocol';
import type { RunModels, RunScenario } from './run-models';
import { playedScenarioOf, scenarioStatusIn } from './run-models';

export interface CaseBadge {
  readonly position: Position;
  readonly label: string;
  readonly tooltip: string;
  readonly paddingLeft: true;
}

/** At the end of each scenario line, or each example row, the case the last run says it tests. */
export function caseBadges(project: EditorProject, file: string, text: string, runs: RunModels, translate: Translator): CaseBadge[] {
  const lines = text.split('\n');
  const feature = path.relative(project.root, file);
  return readScenarioRunLines(text).flatMap((run) => {
    const { line } = run;
    const found = runs.find(playedScenarioOf(feature, run));
    const badge = found === undefined ? undefined : badgeOf(found.scenario, translate, scenarioStatusIn(found));
    if (badge === undefined) return [];
    return [{ position: { line, character: (lines[line] ?? '').trimEnd().length }, label: badge.label, tooltip: badge.tooltip, paddingLeft: true as const }];
  });
}

const FAILED_STATUSES: readonly (string | undefined)[] = ['failed', 'undefined', 'ambiguous'];

/** A run that did not pass, a step undefined or ambiguous included. */
export const isFailure = (status: string | undefined): boolean => FAILED_STATUSES.includes(status);

type Badge = { label: string; tooltip: string; intention: Intention };

/**
 * The nominal case or an error case, and its scope only where it matters. Only read, never judged here: the library
 * decides, so that the IDE and the report's checklist agree. Nothing for a scenario where no actor plays an action. A
 * scenario whose last run failed keeps its case, said failed: a green nominal would read as a scenario that passed.
 */
export function badgeOf(scenario: RunScenario, translate: Translator, status?: string): Badge | undefined {
  const failed = isFailure(status);
  const badge = caseBadgeOf(scenario, translate, failed);
  if (badge === undefined || !failed) return badge;
  return { label: `${badge.label}${translate('editor.badge.failed')}`, tooltip: `${badge.tooltip} ${translate('editor.badge.failedTooltip')}`, intention: 'failed' };
}

function caseBadgeOf(scenario: RunScenario, translate: Translator, failed: boolean): Badge | undefined {
  const cases = scenario.cases;
  if (cases === undefined) return undefined;
  const codes = scenario.outcomes ?? [];
  const answered = codes.length === 0 ? translate('editor.badge.noCode') : translate('editor.badge.answered', { codes: codes.join(', ') });
  const tooltip = `${answered}. ${scopeExplanation(scenario, translate)}`;
  const { relation, reading } = scenario.scope ?? {};

  if (reading === 'possibleLeak') return { label: translate('editor.badge.leak'), tooltip: `${tooltip} ${translate('editor.badge.leakTooltip')}`, intention: 'failed' };
  if (cases.length === 0) return undefined;
  if (cases.every((kind) => kind === 'undetermined')) return { label: `? ${translate('case.undetermined')}`, tooltip, intention: 'unchecked' };

  const named = cases.map((kind) => translate(`case.${kind}` as MessageKey)).join(' · ');
  const notJudged = relation === 'unjudged' ? translate('editor.badge.scopeNotJudged') : '';
  if (cases.includes('nominal')) return { label: `${failed ? '' : '✓ '}${named}${relation === 'inScope' ? translate('editor.badge.inScope') : notJudged}`, tooltip, intention: 'passed' };
  const errorCodes = codes.filter((code) => !code.startsWith('2'));
  const withCodes = errorCodes.length === 0 ? named : `${named} · ${errorCodes.join(', ')}`;
  return { label: `⊘ ${withCodes}${relation === 'outOfScope' ? translate('editor.badge.outOfScope') : notJudged}`, tooltip, intention: 'warning' };
}

function scopeExplanation(scenario: RunScenario, translate: Translator): string {
  const scope = scenario.scope;
  if (scope === undefined) return translate('editor.badge.noScope');
  switch (scope.relation) {
    case 'inScope':
      return translate('editor.badge.whyInScope');
    case 'outOfScope':
      return scope.reading === 'isolated' ? translate('editor.badge.whyIsolated') : translate('editor.badge.whyOutOfScope');
    case 'unjudged':
      return translate('editor.badge.whyUnjudged');
  }
}
