import path from 'node:path';
import type { EditorProject, FeatureSteps, ResolvedStep } from '../workspace/editor-project';
import { lineRange, uriOf } from '../workspace/locations';
import type { Location } from '../protocol';
import { posixPath } from '../../../support/posix-path';

/** The steps of every feature that play a use case. */
export function useCaseReferences(project: EditorProject, name: string): Location[] {
  if (project.useCaseSite(name) === undefined) return [];
  return project.stepsWhere((step, feature) => playsUseCase(project, feature, step, name)).map(({ file, step }) => ({ uri: uriOf(file), range: lineRange(step.line, step.textStart, step.textEnd) }));
}

export function identifierAt(lineText: string, character: number): string | undefined {
  for (const match of lineText.matchAll(/[\p{L}_$][\p{L}\p{N}_$]*/gu)) {
    if (character >= match.index && character <= match.index + match[0].length) return match[0];
  }
  return undefined;
}

/** The feature steps read by the definition written around this 0-based line of a steps file. */
export function definitionReferences(project: EditorProject, file: string, line: number): Location[] {
  const relative = posixPath(path.relative(project.root, file));
  const enclosing = project.declarations
    .filter((declaration) => declaration.file === relative && declaration.line - 1 <= line)
    .sort((left, right) => left.line - right.line)
    .at(-1);
  if (enclosing === undefined) return [];
  return project.stepsReading(enclosing).map(({ file: feature, step }) => ({ uri: uriOf(feature), range: lineRange(step.line, step.textStart, step.textEnd) }));
}

/** The step that performs it, or the one that delivers the event it is triggered by in a scenario its tag names. */
export function playsUseCase(project: EditorProject, { file, steps }: FeatureSteps, step: ResolvedStep, name: string): boolean {
  const declarations = step.played.flatMap(({ matches }) => matches.map(({ declaration }) => declaration));
  if (declarations.some((declaration) => declaration.performs === name)) return true;
  if (!declarations.some((declaration) => declaration.receives !== undefined)) return false;
  const scenarios = [...project.playedByScenario(file, project.textOf(file), steps)];
  return scenarios.some(([blockLine, { triggered }]) => (step.inBackground || blockLine === step.blockLine) && triggered.includes(name));
}
