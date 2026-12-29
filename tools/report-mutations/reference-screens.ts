import { factsIn } from '../../packages/cucumber/src/model/facts/run/persisted-model';
import fs from 'node:fs';
import path from 'node:path';
import { frozenFactsNamed } from '../../packages/cucumber/test/report/invariants/bench-models';
import { modelFileName } from '../../packages/cucumber/src/configuration/project/reports-layout';
import { benchScreensOf, referenceOf } from '../report-views/bench';
import { departuresFrom } from '../report-views/references';
import { replayTolerant } from '../report-views/replay-tolerance';
import { daysOfTheRun, withoutTheDays } from '../report-views/run-days';

/**
 * The frozen model of the bench is the image of one run: comparing a fresh run of the same project to its reference
 * tells that the facts a run collects still give the screens they gave, on the screens no suite reads besides.
 */
/** What a project's screens draw by chance: read alike on both sides, given the scenarios each run played. */
export type ProjectTolerance = (screen: unknown, scenariosPlayed: ReadonlySet<string>) => unknown;

/** The key a screen gives a scenario of a run: its feature from the features folder, its line, its name. */
function scenariosPlayedIn(facts: unknown): ReadonlySet<string> {
  const runs = (facts as { run?: { runs?: readonly { feature: string; line: number; scenario: string }[] } }).run?.runs ?? [];
  return new Set(runs.map((run) => `${run.feature.replace(/^.*?features\//, '')}:${run.line}|${run.scenario}`));
}

export function departuresFromTheReference(name: string, played: { readonly service: string; readonly reports: string }, tolerance: ProjectTolerance = (screen) => screen): string[] {
  const project = (JSON.parse(fs.readFileSync(path.join(played.service, 'package.json'), 'utf8')) as { name: string }).name;
  const modelFile = path.join(played.reports, modelFileName(project));
  const written: unknown = JSON.parse(fs.readFileSync(modelFile, 'utf8'));
  const fresh = factsIn(written, modelFile);
  const frozen = frozenFactsNamed(`${name}.model.json`);
  const screens = tolerance(withoutTheDays(benchScreensOf(name, written), daysOfTheRun(fresh)), scenariosPlayedIn(fresh)) as ReturnType<typeof benchScreensOf>;
  return departuresFrom(referenceOf(name), screens, (screen) => replayTolerant(tolerance(withoutTheDays(screen, daysOfTheRun(frozen)), scenariosPlayedIn(frozen))));
}
