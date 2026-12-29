import type { NamedProjectFolder } from '../../../../workspace/registry/identity/project-identity';
import { machineStore } from '../../../../workspace/history/run-history';
import { RunRepository, type RunAddress } from '../../../../workspace/history/run-repository';
import type { ProjectStore } from '../../../../workspace/history/project-store';
import { registeredRunFile } from '../../../../workspace/history/store-seeding';
import { registryAllowed } from '../../../../workspace/registry/registration';
import { userProjects, type ProjectsAccess } from '../../../../workspace/registry/user-registry';
import type { ReportModel } from '../../../../model/judgements/project/model';
import { readFrozenModel } from '../../../../model/judgements/project/project-glance';
import type { PartialRunBanner } from '../frame/partial-run-banner';
import { renderFromModel, type RenderOptions } from './render-report';

/**
 * The report of a project's run of reference, rendered from its frozen model: its last complete run, else a partial
 * one saying so. Never the HTML file its last run wrote, which a partial run overwrites. None before a run.
 */
export function referenceReportOf(runs: RunRepository, options: Pick<RenderOptions, 'locale' | 'projects' | 'rail' | 'title'>): string | undefined {
  const { complete, partial } = runs.reference();
  const files = complete ?? partial?.files;
  const model = files === undefined ? undefined : readFrozenModel(files);
  if (model === undefined) return undefined;
  const banner = complete === undefined ? partialBannerOf(runs) : undefined;
  const alone = banner === undefined ? {} : { partialRun: banner };
  const branch = complete === undefined ? undefined : runs.shown().track;
  return renderFromModel(model as ReportModel, { ...options, ...alone, ...(branch !== undefined ? { branch } : {}) });
}

/** The report of the run kept for the branch and the stack an address names; none when none is kept there. */
export function chosenReportOf(runs: RunRepository, address: RunAddress, options: Pick<RenderOptions, 'locale' | 'projects' | 'rail' | 'title'>): string | undefined {
  const chosen = runs.keptByAddressNames(address.track, address.stack);
  if (chosen === undefined) return undefined;
  const model = readFrozenModel(chosen.files);
  return model === undefined ? undefined : renderFromModel(model as ReportModel, { ...options, branch: chosen.track });
}

/**
 * For the pages a served report shows of the other projects of the machine: the report of reference of each, read
 * from the machine's store, opened once; none where the registry is off, the file its last run wrote then served.
 */
export function machineReportsOf(options: Pick<RenderOptions, 'locale'>, access: ProjectsAccess = userProjects()): (project: RegisteredReport) => string | undefined {
  const runsOf = machineRunsOf(access);
  return (project) => {
    const runs = runsOf(project);
    return runs === undefined ? undefined : referenceReportOf(runs, options);
  };
}

/** When each project of the machine played its run of reference; none where the registry is off. */
export function machineReferenceDatesOf(access: ProjectsAccess = userProjects()): (project: RegisteredReport) => Date | undefined {
  const runsOf = machineRunsOf(access);
  return (project) => runsOf(project)?.referenceDate();
}

/** The runs of each project of the machine, its store opened once; none where the registry is off. */
function machineRunsOf(access: ProjectsAccess): (project: RegisteredReport) => RunRepository | undefined {
  if (!registryAllowed(access.env)) return () => undefined;
  let store: ProjectStore | undefined;
  return (project) => {
    store ??= machineStore(access);
    return RunRepository.ofClone(project, registeredRunFile(project), store);
  };
}

/** A project as the registry knows it: enough to find its clone's run. */
export interface RegisteredReport extends NamedProjectFolder {
  readonly report?: string;
  readonly launch?: { readonly runFile: string };
}

/** What the report of a project's last run says of itself when that run played part of the suite; nothing otherwise. */
export function partialBannerOf(runs: RunRepository): PartialRunBanner | undefined {
  const partial = runs.partialCloneRun();
  return partial === undefined ? undefined : { played: partial.played.played, total: partial.played.total, at: partial.at };
}
