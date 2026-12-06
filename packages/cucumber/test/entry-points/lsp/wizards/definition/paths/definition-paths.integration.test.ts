import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { definitionWizardOn, exploredFeature, projectAt, textSamples } from './explored-starts';
import { GAP_CAUSES, PATHS_GAPS, pathsKey, showsOneOf } from './known-gaps';
import { caseOf } from './path-cases';
import { defectsOf, isSound } from './path-checks';
import { EXPLORED_PROJECTS } from './starts';
import { explore } from './wizard-paths';
import { ProjectCompiler } from './written-project';

const translate = createTranslator(CATALOGS.en, 'en');

/**
 * Every path of the assistant, from steps of real projects: it ends on a definition the project compiles and the step
 * reads, or on a question that says why it cannot go on. One finished path per case is written and compiled: the file
 * chosen changes neither.
 */
describe.each(EXPLORED_PROJECTS.filter((explored) => explored.name !== 'initialised'))('every path of the assistant in $name', (explored) => {
  const project = projectAt(explored.directory);
  const compiler = new ProjectCompiler(path.join(explored.directory, 'tsconfig.json'));

  it.each(explored.starts.map((start) => [start.step, start] as const))('%s', { timeout: 1_800_000 }, (_step, start) => {
    const { paths, remarks } = explore(definitionWizardOn(project, start, translate), textSamples);
    const unfinished = paths
      .filter((found) => found.end.kind !== 'finished' && found.end.kind !== 'blocked')
      .map((found) => `${found.end.kind}: ${found.answers.map(([id, value]) => `${id}=${value}`).join(' ')}`);
    const cases = new Map(paths.filter((found) => found.end.kind === 'finished').map((found) => [caseOf(start.step.split(' ')[0]!, explored.migrates === true, found.answers), found]));
    const unsound = [...cases].flatMap(([kind, found]) => {
      if (found.end.kind !== 'finished') return [];
      const defects = defectsOf(project, compiler, exploredFeature(project, start), found.end.walk);
      return isSound(defects) ? [] : [{ kind, defects }];
    });
    const known = PATHS_GAPS[pathsKey(explored.name, start.step)] ?? [];
    const beyond = unsound.filter(({ defects }) => !showsOneOf(known, defects));
    const said = [
      ...known.map((gap) => `known gap, to take off the list once these paths hold: ${GAP_CAUSES[gap.cause]}`),
      ...beyond.map(({ kind, defects }) => `${kind}: ${JSON.stringify(defects)}`),
    ].join('\n');

    expect(
      {
        unfinished: [...unfinished].sort(),
        remarks: remarks.map((remark) => `${remark.step}: ${remark.remark}`).sort(),
        unsoundBeyondTheGaps: beyond.map(({ kind }) => kind),
        gapsNoPathShows: known.filter((gap) => gap.unsound !== undefined && !unsound.some(({ defects }) => gap.unsound!(defects))).map((gap) => gap.cause),
      },
      said,
    ).toEqual({
      unfinished: known.flatMap((gap) => gap.unfinished ?? []).sort(),
      remarks: known.flatMap((gap) => gap.remarks ?? []).sort(),
      unsoundBeyondTheGaps: [],
      gapsNoPathShows: [],
    });
  });
});
