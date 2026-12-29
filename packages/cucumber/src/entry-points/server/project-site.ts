import fs from 'node:fs';
import path from 'node:path';
import { check, type CheckResult } from '../../model/check';
import { usableRunConfig, projectLocale } from '../../configuration/project/run-config';
import { namesOf, shownNameOf } from '../../workspace/registry/identity/project-identity';
import type { ProjectChoice } from '../../workspace/registry/applications/project-choices';
import { httpRoutesInput } from '../cli/options';
import { readRunAssets, readRunFile, readRunHeldSystems } from '../../model/facts/run/run-file';
import { frozenFilesBeside, frozenRunDate, readFrozenModel, readFrozenRevision, lastRunIn, unreadModelOf, type FrozenFiles } from '../../model/judgements/project/project-glance';
import { gitRunner } from '../../workspace/history/git-run';
import { sourcesRevisionOf, sourcesUnchangedSince, suiteSourcesOf } from '../../workspace/history/sources-revision';
import type { ProjectHistoryView } from '../../workspace/history/trends/project-history-view';
import { projectAddresses, renderProjectHome } from '../../report/pages/project/project-home-page';
import { reportFrameOf } from '../../report/pages/shared/frame/report-frame';
import { CATALOGS, createTranslator } from '../../i18n';
import { declareDomainTag, type DeclaredDomainTag } from '../cli/commands/declare-domain-tag';
import { declareSequenceTrace } from '../cli/commands/declare-sequence-trace';
import { isEnvironmentLog } from '../cli/run/failure/run-failure';
import { readSequenceDiagnosis, suggestedTraceOf } from '../../model/sequence/sequence-diagnosis-reader';
import { renderFromModel, renderReportV2, type ReportSettings } from '../../report/pages/run-report/document/render-report';
import type { ReportModel } from '../../model/judgements/project/model';
import type { PartialRunBanner } from '../../report/pages/run-report/frame/partial-run-banner';
import { RunRepository, type RunAddress, type ShownRuns } from '../../workspace/history/run-repository';
import { analysedPlaces, sourcesChangedSince } from './runs/sources-changed';
import { messagePage, noBranchRunPage } from './message-page';
import { unreadRunKey } from '../../report/pages/shared/glance/unread-run';
import { branchRunGlimpsesOf } from '../../workspace/history/branches/branch-run-glimpses';
import type { GroupingHint } from '../../model/judgements/application/application-exchanges';
import type { HubPanel } from '../../report/pages/shared/hub/hub-offer';
import type { ProjectLaunch } from '../../workspace/registry/project-launch';

export type ProjectView = 'home' | 'report' | 'analyse' | 'execution' | 'partial';

/** The page an address below a project's path names, and the run of a branch and a stack an execution's address chooses. */
export function projectViewOf(rest: string): { readonly view: ProjectView; readonly chosen?: RunAddress } {
  const chosen = /^execution\/([^/]+)(?:\/([^/]+))?$/.exec(rest);
  if (chosen !== null) return { view: 'execution', chosen: { track: decodeURIComponent(chosen[1]!), stack: decodeURIComponent(chosen[2] ?? '') } };
  return { view: rest === 'home' || rest === 'analyse' || rest === 'execution' || rest === 'partial' ? rest : 'report' };
}

/** What a project's pages show of the others and of the user: read at each page, the registry moves. */
export interface SiteSurroundings {
  /** The projects the title switches between, this one marked current; none when it is alone. */
  readonly choices: () => readonly ProjectChoice[];
  /** Projects this one exchanges events with while no application holds them all; none to offer. */
  readonly groupingHint?: () => GroupingHint | undefined;
  /** Its own shared repository, when it belongs to no application; none otherwise. */
  readonly hub?: () => HubPanel | undefined;
  readonly settings: () => ReportSettings;
  /** Where this project's page asks to declare its `sequenceTrace`. */
  readonly sequenceDeclarationAddress: () => string;
  /** Where this project's page asks to associate an API tag with a domain. */
  readonly domainTagsAddress: () => string;
  /** Where this project's page opens a log its failed run named, the log's name appended. */
  readonly runLogAddress: () => string;
  /** Whether this project's tests are running: its page, opened meanwhile, joins the run rather than offering one. */
  readonly isRunning: () => boolean;
  /** Where this project's page starts the rebuilding of its past, and follows it; none where no history is kept. */
  readonly backfillAddress?: () => string;
  /** Where this project's History panel asks what changed between two of its points. */
  readonly historyChangesAddress?: () => string;
  /** The project's history on this machine; none without one. */
  readonly history?: () => ProjectHistoryView | undefined;
  /** The project's runs: its clone's, and those the store keeps. */
  readonly runs?: () => RunRepository;
}

/**
 * The pages of one confided project, rendered afresh at each request from its own folder: a run started
 * meanwhile, from the page or a terminal, shows at the next refresh.
 */
export class ProjectSite {
  constructor(
    readonly launch: ProjectLaunch,
    private readonly id: () => string,
    private readonly surroundings: SiteSurroundings,
  ) {}

  analyse(runFile?: string): CheckResult {
    const heldSystems = runFile === undefined ? undefined : readRunHeldSystems(runFile);
    return check({ root: this.launch.root, features: this.launch.features, steps: this.launch.steps, heldSystems });
  }

  /** Associates an API tag with a domain in the project's configuration. */
  declareDomainTag(domain: string, tag: string): DeclaredDomainTag {
    return declareDomainTag(this.launch.path, domain, tag);
  }

  /** Declares the project's `sequenceTrace` in its configuration; answers the file written. */
  declareSequenceTrace(): string {
    return declareSequenceTrace(this.launch.path, suggestedTraceOf({ projectPath: this.launch.path, runFile: this.launch.runFile }));
  }

  /** A log of the environment, whole, which the end of a failed run points to; none for any other file. */
  runLog(name: string): string | undefined {
    if (!isEnvironmentLog(name)) return undefined;
    try {
      return fs.readFileSync(path.join(path.dirname(this.launch.runFile), name), 'utf8');
    } catch {
      return undefined;
    }
  }

  /**
   * The runs the pages show: this clone's last, unless it played part of the suite since a complete one the store
   * keeps — a colleague's too, fetched from the repository, on a machine that never ran the tests. None before either.
   */
  private shownRuns(): ShownRuns {
    const clone = fs.existsSync(this.launch.runFile) ? frozenFilesBeside(this.launch.runFile, this.launch.name) : undefined;
    return (this.surroundings.runs?.() ?? new RunRepository(this.launch, undefined, clone)).reference();
  }

  /**
   * `report` is the last complete execution, rendered from the model it froze, else the analysis: the page a project's
   * address leads to. An execution whose address names a branch and a stack is the run kept there.
   */
  page(view: ProjectView, chosen?: RunAddress): string {
    const runs = this.shownRuns();
    if (view === 'execution' && chosen !== undefined) return this.chosenRun(chosen, runs);
    const run = runs.complete ?? runs.partial?.files;
    // The partial run a complete one outlives kept no model of its own: the suite's is beside its run file.
    if (view === 'partial' && runs.partial !== undefined && runs.complete !== undefined) return this.report(runs.partial.files.run, this.bannerOf(runs));
    if (view === 'home' || ((view === 'execution' || view === 'partial') && run === undefined)) return this.home(run, runs);
    if (view === 'analyse' || run === undefined) return this.report(undefined);
    const partialRun = runs.complete === undefined ? this.bannerOf(runs) : undefined;
    const branch = runs.complete === undefined ? undefined : this.surroundings.runs?.().shown().track;
    return fs.existsSync(run.model) ? this.reportOfModel(run, partialRun, branch) : this.report(run.run, partialRun);
  }

  /** The run kept for a branch and a stack; the one of reference keeps what its report says of a partial run since. */
  private chosenRun(address: RunAddress, runs: ShownRuns): string {
    const chosen = this.surroundings.runs?.().keptByAddressNames(address.track, address.stack);
    if (chosen === undefined) return this.noRunAt(address);
    if (runs.complete?.model === chosen.files.model) return this.page('execution');
    return this.reportOfModel(chosen.files, undefined, chosen.track);
  }

  private noRunAt(address: RunAddress): string {
    const locale = this.locale();
    return noBranchRunPage(createTranslator(CATALOGS[locale], locale), shownNameOf(this.launch), address);
  }

  private reportOfModel(files: FrozenFiles, partialRun: PartialRunBanner | undefined, branch: string | undefined): string {
    const ranAt = files.at ?? frozenRunDate(files);
    const unread = unreadModelOf(files);
    if (unread !== undefined) return messagePage(createTranslator(CATALOGS[this.locale()], this.locale())(unreadRunKey(unread)));
    return renderFromModel({ ...(readFrozenModel(files) as ReportModel), project: shownNameOf(this.launch) }, {
      locale: this.locale(),
      projects: this.surroundings.choices(),
      settings: this.surroundings.settings(),
      presence: true,
      sequenceDeclarationAddress: this.surroundings.sequenceDeclarationAddress(),
      domainTagsAddress: this.surroundings.domainTagsAddress(),
      sequenceDiagnosis: readSequenceDiagnosis({ projectPath: this.launch.path, runFile: this.launch.runFile }),
      ...(partialRun !== undefined ? { partialRun } : {}),
      ...(branch !== undefined ? { branch } : {}),
      ...(ranAt !== undefined && this.sourcesWrittenSince(files, ranAt) ? { sourcesChanged: { analysisAddress: projectAddresses(this.id()).analyse } } : {}),
      ...this.frame(),
    });
  }

  /**
   * Whether files of the suite were written since its run. On the commit the run read, with no change in its sources
   * then or now, a file written again holds what the run read: only git tells it, the dates of the files cannot.
   */
  private sourcesWrittenSince(files: FrozenFiles, ranAt: Date): boolean {
    if (!sourcesChangedSince(this.launch, ranAt)) return false;
    const suite = suiteSourcesOf({ root: this.launch.root, project: this.launch.path, ...(this.launch.httpRoutes !== undefined ? { httpRoutes: this.launch.httpRoutes } : {}) });
    // Steps may lie outside the folder of the suite: every file the analysis reads is asked of git too.
    const now = sourcesRevisionOf(gitRunner(this.launch.path), [...suite, ...analysedPlaces(this.launch)]);
    return !sourcesUnchangedSince(readFrozenRevision(files), now);
  }

  /** The rail of the server's home, this project marked, and the project's name for the bar: served, the report keeps the home's frame. */
  private frame(): { rail: string; title: string } {
    return reportFrameOf(this.surroundings.choices(), { name: shownNameOf(this.launch), path: this.launch.path }, this.locale(), this.surroundings.groupingHint?.());
  }

  /** What the report of the partial run says of itself, and where the complete one opens, if one was made. */
  private bannerOf(runs: ShownRuns): PartialRunBanner | undefined {
    if (runs.partial === undefined) return undefined;
    const { played, at } = runs.partial;
    return { played: played.played, total: played.total, at, ...(runs.complete !== undefined ? { completeAddress: projectAddresses(this.id()).execution } : {}) };
  }

  private home(run: FrozenFiles | undefined, runs: ShownRuns): string {
    const hasRun = run !== undefined;
    const historyChanges = this.surroundings.historyChangesAddress?.();
    const backfill = this.surroundings.backfillAddress?.();
    const addresses = {
      ...projectAddresses(this.id()),
      runLog: this.surroundings.runLogAddress(),
      ...(historyChanges !== undefined ? { historyChanges } : {}),
      ...(backfill !== undefined ? { backfill } : {}),
    };
    const repository = this.surroundings.runs?.();
    return renderProjectHome({
      hasRun,
      branchRuns: repository === undefined ? undefined : branchRunGlimpsesOf(repository, addresses.execution),
      project: shownNameOf(this.launch),
      projectPath: this.launch.path,
      canRun: true,
      locale: this.locale(),
      projects: this.surroundings.choices(),
      ...hintOf(this.surroundings.groupingHint?.()),
      ...hubOf(this.surroundings.hub?.()),
      addresses,
      ...lastRunIn(run),
      ...(runs.partial !== undefined ? { partialRun: { played: runs.partial.played.played, total: runs.partial.played.total, ...(runs.partial.interrupted === undefined ? {} : { interrupted: runs.partial.interrupted }), at: runs.partial.at, alone: runs.complete === undefined } } : {}),
      history: hasRun ? this.surroundings.history?.() : undefined,
      running: this.surroundings.isRunning(),
      environmentDown: this.environmentDown(),
    });
  }

  private report(runFile: string | undefined, partialRun?: PartialRunBanner): string {
    const analysis = this.analyse(runFile);
    const http = httpRoutesInput({ root: this.launch.root }, { httpRoutes: this.launch.httpRoutes, httpExclude: this.launch.httpExclude }, () => undefined, analysis, this.launch.path);
    const runs = runFile === undefined ? undefined : readRunFile(runFile);
    const assets = runFile === undefined ? undefined : readRunAssets(runFile);
    return renderReportV2(analysis, this.launch.root, http, runs, assets, this.locale(), {
      names: namesOf(this.launch),
      projects: this.surroundings.choices(),
      settings: this.surroundings.settings(),
      presence: true,
      sequenceDeclarationAddress: this.surroundings.sequenceDeclarationAddress(),
      domainTagsAddress: this.surroundings.domainTagsAddress(),
      sequenceDiagnosis: readSequenceDiagnosis({ projectPath: this.launch.path, runFile: this.launch.runFile }),
      ...(partialRun !== undefined ? { partialRun } : {}),
      ...this.frame(),
    });
  }

  /** The command that tears the project's environment down, as its configuration declares it; none when unreadable. */
  private environmentDown(): string | undefined {
    return usableRunConfig(this.launch.path).env?.down;
  }

  locale() {
    return projectLocale(this.launch.path, process.env);
  }
}

function hintOf(hint: GroupingHint | undefined): { hint?: GroupingHint } {
  return hint === undefined ? {} : { hint };
}

function hubOf(hub: HubPanel | undefined): { hub?: HubPanel } {
  return hub === undefined ? {} : { hub };
}
