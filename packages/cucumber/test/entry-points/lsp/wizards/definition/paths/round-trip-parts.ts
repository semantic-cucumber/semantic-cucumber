import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { EditorProject } from '../../../../../../src/entry-points/lsp/workspace/editor-project';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { projectAt } from './explored-starts';
import { GAP_CAUSES, ROUND_TRIP_GAPS, roundTripKey } from './known-gaps';
import type { Representative } from './round-trip-representatives';
import { writtenAgain } from './round-trip';
import { ProjectCompiler } from './written-project';

/**
 * What the authors of demo-shop wrote, the assistant knows how to write: each definition standing for a way of writing
 * one is taken out of its project, and one path of the assistant on a step it read writes it again. ROUND_TRIP=all
 * replays every definition of demo-shop, ROUND_TRIP_ONLY those whose place holds a text.
 *
 * A definition the assistant is known not to write again is listed with its cause: the suite stays green on what is known,
 * so that a red is a change, of the assistant or of demo-shop. Proving that no path writes it takes them all, minutes for
 * a screen: `npm run test:paths:gaps` does. The everyday run walks the closest paths alone, where the assistant would
 * write it as soon as it knew how.
 */

const translate = createTranslator(CATALOGS.en, 'en');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEMO_SHOP = path.join(HERE, '../../../../../../../../apps/demo-shop');
const listed = process.env.ROUND_TRIP === 'all' ? 'round-trip-all.json' : 'round-trip-representatives.json';
const only = process.env.ROUND_TRIP_ONLY;
const listedDefinitions = (JSON.parse(fs.readFileSync(path.join(HERE, listed), 'utf8')) as Representative[]).filter(
  (representative) => only === undefined || `${representative.project}/${representative.file}:${representative.line}`.includes(only),
);

/** More than twice the paths the definitions written again have needed. */
const CLOSEST_PATHS = 50;

const isKnownGap = (representative: Representative): boolean => ROUND_TRIP_GAPS[roundTripKey(representative)] !== undefined;

export function replayDefinitions(): void {
  replay(
    listedDefinitions.filter((representative) => !isKnownGap(representative)),
    ({ name, project, compiler }, representative) => {
      const roundTrip = writtenAgain(project, compiler, representative, translate);

      expect({ at: `${name}/${representative.file}:${representative.line}`, ...roundTrip }).toMatchObject({ verdict: 'written again' });
    },
  );
  replay(
    listedDefinitions.filter(isKnownGap),
    ({ project, compiler }, representative) => {
      const { verdict } = writtenAgain(project, compiler, representative, translate, CLOSEST_PATHS);

      expect(verdict, toldOf(representative)).not.toBe('written again');
    },
    'known gap, ',
  );
}

export const GAP_PARTS = 4;

/** The known gaps of one part, from 1 to `GAP_PARTS`, every path walked. */
export function replayKnownGaps(part: number): void {
  replay(
    listedDefinitions.filter(isKnownGap).filter((_, index) => index % GAP_PARTS === part - 1),
    ({ name, project, compiler }, representative) => {
      const roundTrip = writtenAgain(project, compiler, representative, translate);

      expect({ at: `${name}/${representative.file}:${representative.line}`, ...roundTrip }, toldOf(representative)).toMatchObject({ verdict: ROUND_TRIP_GAPS[roundTripKey(representative)]!.verdict });
    },
  );
}

function toldOf(representative: Representative): string {
  return `known gap, to take off the list once the assistant writes it again: ${GAP_CAUSES[ROUND_TRIP_GAPS[roundTripKey(representative)]!.cause]}`;
}

interface Replayed {
  readonly name: string;
  readonly project: EditorProject;
  readonly compiler: ProjectCompiler;
}

function replay(representatives: readonly Representative[], check: (within: Replayed, representative: Representative) => void, prefix = ''): void {
  // ROUND_TRIP_ONLY may leave none: a test file without tests is an error to Vitest.
  if (representatives.length === 0) it.skip('has no definition to write again', () => undefined);

  describe.each([...new Set(representatives.map((representative) => representative.project))])(`${prefix}the definitions of %s written again by the assistant`, (name) => {
    const directory = path.join(DEMO_SHOP, name);
    const within = { name, project: projectAt(directory), compiler: new ProjectCompiler(path.join(directory, 'tsconfig.json')) };
    const ofProject = representatives.filter((representative) => representative.project === name);

    it.each(ofProject.map((representative) => [`${representative.writing.family} — ${representative.pattern}`, representative] as const))('%s', { timeout: 1_800_000 }, (_told, representative) => check(within, representative));
  });
}
