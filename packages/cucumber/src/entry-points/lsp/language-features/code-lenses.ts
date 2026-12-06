import path from 'node:path';
import type { Translator } from '../../../i18n';
import type { Shows } from '../workspace/display-settings';
import type { EditorProject, ResolvedStep } from '../workspace/editor-project';
import { readFeatureBlocks, readScenarioRunLines } from '../workspace/feature-steps';
import { playedScenarioOf } from '../runs/run-models';
import { lineRange, locationAt } from '../workspace/locations';
import type { Command, Range } from '../protocol';
import type { RunModels } from '../runs/run-models';

export interface Lens {
  readonly range: Range;
  readonly command: Command;
}

/** Over each scenario, the use cases it plays, and its Box for each run the last one measured. */
export function featureLenses(project: EditorProject, file: string, text: string, steps: readonly ResolvedStep[], runs: RunModels, translate: Translator, shows: Shows): Lens[] {
  const target = path.relative(project.displayRoot, file);
  const runLines = readScenarioRunLines(text);
  return readFeatureBlocks(text)
    .filter((block) => block.kind === 'scenario')
    .flatMap((block) => {
      const boxes = runLines
        .filter((run) => shows('featureFiles.boxLens') && run.blockLine === block.line && runs.find(playedScenarioOf(path.relative(project.root, file), run))?.execution !== undefined)
        .map((run): Lens => ({ range: lineRange(run.line), command: openView(translate('editor.lens.box'), 'box', `${target}:${run.line + 1}`) }));
      const useCases = shows('featureFiles.useCaseLens') ? useCaseLenses(project, block.line, project.useCasesPlayedIn(file, text, block.line, steps), translate) : [];
      return [...useCases, ...boxes];
    });
}

function useCaseLenses(project: EditorProject, line: number, useCases: readonly string[], translate: Translator): Lens[] {
  return useCases.flatMap((name): Lens[] => {
    const action = project.action(name);
    const site = project.useCaseSite(name);
    if (action === undefined || site === undefined) return [];
    return [{ range: lineRange(line), command: { title: translate('editor.lens.useCase', { description: action.description }), command: 'semanticCucumber.reveal', arguments: [{ location: locationAt(site.file, site.line) }] } }];
  });
}

function openView(title: string, kind: 'box', target: string): Command<'semanticCucumber.openView'> {
  return { title, command: 'semanticCucumber.openView', arguments: [{ kind, target }] };
}
