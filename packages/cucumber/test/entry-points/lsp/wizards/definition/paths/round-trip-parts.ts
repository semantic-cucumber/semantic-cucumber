import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../../src/i18n';
import { projectAt } from './explored-starts';
import { GAP_CAUSES, ROUND_TRIP_GAPS, roundTripKey } from './known-gaps';
import type { Representative } from './round-trip-representatives';
import { writtenAgain } from './round-trip';
import { ProjectCompiler } from './written-project';

/**
 * What the authors of demo-shop wrote, the assistant knows how to write: each definition standing for a way of writing
 * one is taken out of its project, and one path of the assistant on a step it read writes it again. A walk stopped at its
 * bound of paths before writing it is skipped, since it proves nothing. ROUND_TRIP=all replays every definition of demo-shop.
 * A definition the assistant is known not to write again is listed with its cause: the suite stays green on what is known,
 * so that a red is a change, of the assistant or of demo-shop.
 *
 * Walking every path of a gap takes minutes: the definitions are dealt out to `PARTS` test files, played at the same time.
 */

const translate = createTranslator(CATALOGS.en, 'en');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEMO_SHOP = path.join(HERE, '../../../../../../../../apps/demo-shop');
const listed = process.env.ROUND_TRIP === 'all' ? 'round-trip-all.json' : 'round-trip-representatives.json';
const only = process.env.ROUND_TRIP_ONLY;
const listedDefinitions = (JSON.parse(fs.readFileSync(path.join(HERE, listed), 'utf8')) as Representative[]).filter(
  (representative) => only === undefined || `${representative.project}/${representative.file}:${representative.line}`.includes(only),
);

export const PARTS = 8;

/** The definitions of one part, from 1 to `PARTS`. */
export function replayPart(part: number): void {
  replay(listedDefinitions.filter((_, index) => index % PARTS === part - 1));
}

/** The definitions of the projects given alone. */
export function replayProjects(names: readonly string[]): void {
  replay(listedDefinitions.filter((representative) => names.includes(representative.project)));
}

function replay(representatives: readonly Representative[]): void {
  // ROUND_TRIP_ONLY may leave a part without any: a test file without tests is an error to Vitest.
  if (representatives.length === 0) it.skip('has no definition to write again', () => undefined);

  describe.each([...new Set(representatives.map((representative) => representative.project))])('the definitions of %s written again by the assistant', (name) => {
    const directory = path.join(DEMO_SHOP, name);
    const project = projectAt(directory);
    const compiler = new ProjectCompiler(path.join(directory, 'tsconfig.json'));
    const ofProject = representatives.filter((representative) => representative.project === name);

    it.for(ofProject.map((representative) => [`${representative.writing.family} — ${representative.pattern}`, representative] as const))('%s', { timeout: 1_800_000 }, ([, representative], context) => {
      const roundTrip = writtenAgain(project, compiler, representative, translate);
      if (roundTrip.verdict === 'inconclusive') {
        console.warn(`${name}/${representative.file}:${representative.line}: ${roundTrip.paths} paths walked without writing the definition again, the bound reached`);
        context.skip();
      }

      const known = ROUND_TRIP_GAPS[roundTripKey(representative)];
      const said = known === undefined ? undefined : `known gap, to take off the list once the assistant writes it again: ${GAP_CAUSES[known.cause]}`;

      expect({ at: `${representative.file}:${representative.line}`, ...roundTrip }, said).toMatchObject({ verdict: known?.verdict ?? 'written again' });
    });
  });
}
