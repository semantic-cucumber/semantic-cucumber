import type { Adapters } from '@semantic-cucumber/system/adapters';
import { projectLocale } from '../../configuration/project/run-config';
import { pathFromHome } from '../../configuration/project/shown-path';
import type { CheckResult } from '../../model/check';
import type { ScenarioRun } from '../../model/facts/run/execution';
import { runsAsShared } from '../../model/facts/run/run-file';
import { readSequenceDiagnosis } from '../../model/sequence/sequence-diagnosis-reader';
import type { RouteReading } from '../../model/judgements/project/route-reading';
import { renderReportV2 } from '../../report/pages/run-report/document/render-report';
import { projectChoices, type ProjectChoice } from '../../workspace/registry/applications/project-choices';
import { namesOf } from '../../workspace/registry/identity/project-identity';
import { projectFolderOf, projectName } from '../../workspace/registry/project-name';
import { projectInPlace } from '../../workspace/registry/project-in-place';

/** What the page of a run is drawn from: the same whether one stack or every stack was played. */
export interface RunPageSources {
  readonly cwd: string;
  readonly root: string;
  readonly analysis: CheckResult;
  readonly routes: RouteReading | undefined;
  readonly runs: readonly ScenarioRun[];
  readonly replayAssets: Adapters.ReplayAssets | undefined;
  readonly runFile: string;
  readonly settingsFile: string;
  readonly port: number;
}

export function runPageProjects(cwd: string, root: string): ProjectChoice[] {
  return projectChoices(projectInPlace({ cwd, root, rootGiven: true }));
}

/**
 * The one recipe of a run's page: the formatter and the matrix both draw it from here. Only a served page offers the
 * machine's other projects: a page written to disk travels, and would tell where they lie.
 */
export function renderRunPage(sources: RunPageSources, servedAmong: readonly ProjectChoice[] = []): string {
  const { cwd, root } = sources;
  return renderReportV2(sources.analysis, root, sources.routes, runsAsShared(sources.runs), sources.replayAssets, projectLocale(cwd, process.env), {
    names: namesOf({ path: projectFolderOf(root, cwd), name: projectName(root, cwd) }),
    projects: servedAmong,
    settings: { file: pathFromHome(sources.settingsFile), port: sources.port },
    sequenceDiagnosis: readSequenceDiagnosis({ projectPath: cwd, runFile: sources.runFile }),
  });
}
