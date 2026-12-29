import fs from 'node:fs';

import { ciStoreOf } from '../../packages/cucumber/src/workspace/history/ci-environment';
import { ProjectStore } from '../../packages/cucumber/src/workspace/history/project-store';
import { projectIdOf, type NamedProjectFolder } from '../../packages/cucumber/src/workspace/registry/identity/project-identity';
import { RunRepository } from '../../packages/cucumber/src/workspace/history/run-repository';
import { mergeProject } from '../../packages/cucumber/src/workspace/sharing/store-merge';
import type { HistoryKept } from './report-suite';

/** The stores the runs kept beside their reports, joined into one as a repository of results joins its jobs'. */
export function historyKeptBy(reportsFolders: readonly string[], joinedFolder: string, project: NamedProjectFolder): HistoryKept {
  fs.rmSync(joinedFolder, { recursive: true, force: true });
  const joined = new ProjectStore(joinedFolder);
  const id = projectIdOf(project);
  for (const reports of reportsFolders) {
    const store = ciStoreOf(reports);
    if (fs.existsSync(store)) mergeProject(new ProjectStore(store), joined, id);
  }
  return {
    snapshots: joined.history.tracks(id).flatMap((track) => joined.history.track(id, track)),
    homeLine: new RunRepository(project, joined, undefined).curve(),
    store: joinedFolder,
    lastReports: reportsFolders.at(-1) ?? joinedFolder,
  };
}
