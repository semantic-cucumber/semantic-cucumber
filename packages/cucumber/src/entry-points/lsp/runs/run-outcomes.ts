import path from 'node:path';
import type { Translator } from '../../../i18n';
import type { EditorProject } from '../workspace/editor-project';
import type { ScenarioOutcome } from '../protocol';
import { scenarioPlayedAs, type RunExecution, type RunModel } from './run-models';
import { splitTarget } from '../views/view-texts';
import { featureTextOf, playedAtLine } from './run-at-line';
import { executionsReadOf, scenarioStatusOf, tellingExecutionOf } from '../../../model/judgements/project/run/scenario-status';
import { inTheseWays } from '../../../configuration/project/variant-names';

/** How each scenario a run was asked to play went, as the model it wrote says (`file:line` from the editor's folder). */
export function runOutcomes(project: EditorProject, model: RunModel | undefined, targets: readonly string[], translate: Translator): { target: string; outcome: ScenarioOutcome }[] {
  return targets.map((target) => {
    const [relative, line] = splitTarget(target);
    const file = relative === undefined ? undefined : path.join(project.displayRoot, relative);
    const played = file === undefined ? undefined : playedAtLine(project.root, file, featureTextOf(project, file), line);
    const scenario = played === undefined || model === undefined ? undefined : scenarioPlayedAs(model.scenarios ?? [], played);
    return { target, outcome: scenario === undefined || model === undefined ? notPlayed(translate) : outcomeOfScenario(scenario.key, model, translate) };
  });
}

function notPlayed(translate: Translator): ScenarioOutcome {
  return { kind: 'errored', message: translate('editor.run.notPlayed') };
}

function outcomeOfScenario(key: string, model: RunModel, translate: Translator): ScenarioOutcome {
  const executions = executionsReadOf(model.execution);
  const status = scenarioStatusOf(key, executions);
  const telling = tellingExecutionOf(key, executions);
  const byDefault = model.execution?.byScenario?.[key];
  if (status === undefined || telling === undefined || byDefault === undefined) return notPlayed(translate);
  const brokenSteps = brokenStepsOf(model.execution?.byScenario?.[telling.key]);
  const message = telling.way === null ? brokenSteps : [inTheseWays([telling.way]), brokenSteps].filter((part) => part !== '').join('\n');
  return outcomeOf(status, byDefault.durationMs, message, translate);
}

function brokenStepsOf(execution: RunExecution | undefined): string {
  const broken = (execution?.steps ?? []).filter((step) => step.status !== 'passed');
  return broken.map((step) => `${step.text ?? ''}${step.message === undefined ? ` (${step.status})` : `\n${step.message}`}`).join('\n\n');
}

function outcomeOf(status: string, durationMs: number | undefined, message: string, translate: Translator): ScenarioOutcome {
  const duration = durationMs === undefined ? {} : { durationMs };
  switch (status) {
    case 'passed':
      return { kind: 'passed', ...duration };
    case 'failed':
      return { kind: 'failed', ...duration, message: message === '' ? translate('editor.run.failed') : message };
    case 'undefined':
    case 'ambiguous':
      return { kind: 'errored', message: message === '' ? translate('editor.run.stepIs', { status }) : message };
    default:
      return { kind: 'skipped' };
  }
}
