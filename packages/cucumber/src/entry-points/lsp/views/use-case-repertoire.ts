import type { ActionDeclaration } from '../../../analysis/declarations/actions';
import type { EditorProject, FeatureStepAt } from '../workspace/editor-project';
import { readFeatureBlocks } from '../workspace/feature-steps';

/** A scenario where a use case is played, and the actor types its step names. */
export interface Played {
  readonly useCase: string;
  readonly actorTypes: readonly string[];
  readonly file: string;
  readonly scenarioLine: number;
  readonly scenarioName: string;
}

/**
 * What an actor is seen doing: a step naming its type plays the use case. A use case several actors play lends each
 * only its own scenarios, and a step naming no type counts for no one.
 */
export function repertoireOf(project: EditorProject, type: string, played: readonly Played[]): { action: ActionDeclaration; played: Played[] }[] {
  const own = played.filter((entry) => entry.actorTypes.includes(type));
  const seen = new Set(own.map((entry) => entry.useCase));
  return project.analysis.actions.filter((action) => seen.has(action.name)).map((action) => ({ action, played: own.filter((entry) => entry.useCase === action.name) }));
}

/** Every step that plays a use case, with the actor types it names and the scenario it belongs to. */
export function playedUseCases(project: EditorProject): Played[] {
  const headings = new Map<string, Map<number, string>>();
  const headingOf = (file: string, line: number) => {
    let names = headings.get(file);
    if (names === undefined) {
      const lines = project.textOf(file).split('\n');
      names = new Map(readFeatureBlocks(project.textOf(file)).map((block) => [block.line, (lines[block.line] ?? '').replace(/^\s*[^:]+:\s*/, '').trim()]));
      headings.set(file, names);
    }
    return names.get(line) ?? '';
  };
  return project
    .stepsWhere((step) => (step.played[0]?.matches ?? []).some(({ declaration }) => declaration.performs !== undefined))
    .flatMap(({ file, step, steps }: FeatureStepAt) => {
      const actorTypes = [...new Set(project.mentionsIn(step, steps).map((mention) => mention.type))];
      return (step.played[0]?.matches ?? []).flatMap(({ declaration }) =>
        declaration.performs === undefined ? [] : [{ useCase: declaration.performs, actorTypes, file, scenarioLine: step.blockLine, scenarioName: headingOf(file, step.blockLine) }],
      );
    });
}
