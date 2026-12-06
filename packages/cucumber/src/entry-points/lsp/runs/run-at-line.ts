import path from 'node:path';
import type { EditorProject } from '../workspace/editor-project';
import { readScenarioRunLines } from '../workspace/feature-steps';
import { playedScenarioOf, type FoundRun, type PlayedScenario, type RunModels } from './run-models';

/** The run of the scenario played at this 1-based line of a feature, as the editor holds its text. */
export function runAtLine(runs: RunModels, root: string, file: string, text: string, line: number): FoundRun | undefined {
  const played = playedAtLine(root, file, text, line);
  return played === undefined ? undefined : runs.find(played);
}

/** The scenario played at this 1-based line of a feature, as a run model is searched for it. */
export function playedAtLine(root: string, file: string, text: string, line: number): PlayedScenario | undefined {
  const played = readScenarioRunLines(text).find((run) => run.line === line - 1);
  return played === undefined ? undefined : playedScenarioOf(path.relative(root, file), played);
}

/** The text of a feature a view or a run names, none for one removed since: it plays no scenario any more. */
export function featureTextOf(project: EditorProject, file: string): string {
  try {
    return project.textOf(file);
  } catch {
    return '';
  }
}
