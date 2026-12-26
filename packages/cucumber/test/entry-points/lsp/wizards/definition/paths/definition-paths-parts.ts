import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { definitionWizardOn, exploredFeature, projectAt, textSamples, type ExploredStart } from './explored-starts';
import { GAP_CAUSES, PATHS_GAPS, pathsKey, showsOneOf } from './known-gaps';
import { BatchCompiler } from './batch-compiler';
import { caseOf } from './path-cases';
import { defectsOfEach, isSound } from './path-checks';
import { EXPLORED_PROJECTS, type ExploredProject } from './starts';
import { explore } from './wizard-paths';

const translate = createTranslator(CATALOGS.en, 'en');

/**
 * Every path of the assistant, from steps of real projects: it ends on a definition the project compiles and the step
 * reads, or on a question that says why it cannot go on. One finished path per case is written and compiled: the file
 * chosen changes neither.
 */
function explorePaths(isPlayed: (key: string) => boolean): void {
  for (const explored of EXPLORED_PROJECTS.filter((candidate) => candidate.name !== 'initialised')) {
    const starts = explored.starts.filter((start) => isPlayed(pathsKey(explored.name, start.step)));
    if (starts.length > 0) describe(`every path of the assistant in ${explored.name}`, () => walkPathsOf(explored, starts));
  }
}

/** A `Then` on a screen has 17,000 paths, minutes to walk: each has a test file of its own, played beside the others. */
const LONGEST = ['storefront — Then the visitor sees the basket total "24.00"', 'storefront — Then the home page shows no promotion'];

export const PATHS_PARTS = LONGEST.length + 1;

/** The steps of one part, from 1 to `PATHS_PARTS`: one of the longest, or all the others for the last. */
export function explorePart(part: number): void {
  explorePaths((key) => (part === PATHS_PARTS ? !LONGEST.includes(key) : key === LONGEST[part - 1]));
}

/** The steps of the everyday run: a project that declares nothing, one to migrate, then an actor, a use case, a change and a screen. */
export const EVERYDAY_STEPS = [
  'orders — Given Dave is a cashier',
  'orders — When the payment of the order "o-1" is received',
  'orders — Then the order "o-1" is now archived',
  'storefront — When a visitor opens the basket',
];

export function exploreEverydaySteps(): void {
  explorePaths((key) => EVERYDAY_STEPS.includes(key) || /^(from-scratch|to-migrate) — /.test(key));
}

function walkPathsOf(explored: ExploredProject, starts: readonly ExploredStart[]): void {
  const project = projectAt(explored.directory);
  const compiler = new BatchCompiler(path.join(explored.directory, 'tsconfig.json'));

  it.each(starts.map((start) => [start.step, start] as const))('%s', { timeout: 1_800_000 }, (_step, start) => {
    const { paths, remarks } = explore(definitionWizardOn(project, start, translate), textSamples);
    const unfinished = paths
      .filter((found) => found.end.kind !== 'finished' && found.end.kind !== 'blocked')
      .map((found) => `${found.end.kind}: ${found.answers.map(([id, value]) => `${id}=${value}`).join(' ')}`);
    const cases = new Map(paths.flatMap(({ answers, end }) => (end.kind === 'finished' ? [[caseOf(start.step.split(' ')[0]!, explored.migrates === true, answers), end.walk] as const] : [])));
    const kinds = [...cases.keys()];
    const unsound = defectsOfEach(project, compiler, exploredFeature(project, start), [...cases.values()]).flatMap((defects, index) => (isSound(defects) ? [] : [{ kind: kinds[index]!, defects }]));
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
}
