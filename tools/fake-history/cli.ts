/**
 * Invents a history for the lib's own test projects, so that the curves can be seen before weeks of runs.
 *
 *   npx tsx tools/fake-history/cli.ts            every registered project inside this repository
 *   npx tsx tools/fake-history/cli.ts <path>…    those projects only
 *   npx tsx tools/fake-history/cli.ts --clear    removes the invented snapshots, real runs kept
 *
 * Each history ends on the project's present, read from the model its last run froze.
 */
import fs from 'node:fs';
import path from 'node:path';
import { storeIdOf } from '../../packages/cucumber/src/workspace/history/project-store';
import { machineStore, revisionOf } from '../../packages/cucumber/src/workspace/history/run-history';
import { snapshotOf, type SnapshotModel } from '../../packages/cucumber/src/workspace/history/trends/project-snapshot';
import { forkOf } from '../../packages/cucumber/src/workspace/history/track-fork';
import { userProjects } from '../../packages/cucumber/src/workspace/registry/user-registry';
import { modelFileName, readReportModelFile } from '../../packages/cucumber/src/model/facts/run/frozen-model';
import { gitRunner } from '../../packages/cucumber/src/workspace/history/git-run';
import { FAKE_SOURCE, fakeHistory, momentOfLastRun, seededRandom, stackOfLastRun } from './fake-history';

const DAYS = 75;
const repository = path.resolve(import.meta.dirname, '..', '..');

interface RegisteredProject {
  readonly path: string;
  readonly name: string;
  readonly model?: string;
}

const argv = process.argv.slice(2);
const clearOnly = argv.includes('--clear');
const asked = argv.filter((argument) => !argument.startsWith('--')).map((argument) => path.resolve(argument));
const access = userProjects();
const registered = (JSON.parse(fs.readFileSync(access.file, 'utf8')) as { projects: RegisteredProject[] }).projects;
const chosen = registered.filter((project) => (asked.length > 0 ? asked.includes(project.path) : project.path.startsWith(`${repository}${path.sep}`)));
const history = machineStore(access).history;

for (const project of chosen) {
  const id = storeIdOf(project.name);
  history.remove(id, (snapshot) => snapshot.source.kind === FAKE_SOURCE.kind && snapshot.source.name === FAKE_SOURCE.name);
  if (clearOnly) {
    console.log(`${project.name}: invented history removed`);
    continue;
  }
  const modelFile = project.model ?? path.join(project.path, 'reports', modelFileName(project.name));
  if (!fs.existsSync(modelFile)) {
    console.log(`${project.name}: skipped, no frozen model (run it once)`);
    continue;
  }
  const git = gitRunner(project.path);
  const revision = revisionOf(git);
  const model: SnapshotModel = readReportModelFile(modelFile);
  const current = revision.branch ?? 'main';
  const runs = history.track(id, current);
  const present = snapshotOf(model, { at: new Date(momentOfLastRun(runs) ?? Date.now()), revision, stack: stackOfLastRun(runs), source: FAKE_SOURCE });
  const side = 'feat/history-demo';
  const fork = current === 'main' ? undefined : forkOf(git, current, 'main');
  const invented = fakeHistory(present, { days: DAYS, current, side, ...(fork !== undefined ? { forkAt: Date.parse(fork) } : {}), random: seededRandom(project.path) });
  for (const snapshot of invented) history.record(id, snapshot);
  console.log(`${project.name}: ${invented.length} snapshots over ${DAYS} days, on main and ${current === 'main' ? side : current} → history/${id}/`);
}
