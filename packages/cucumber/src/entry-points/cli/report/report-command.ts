import { EXIT_CODE, type ExitCode } from '../exit-code';
import fs from 'node:fs';
import { loadRunConfig } from '../../../configuration/project/run-config';
import { ReportsLayout } from '../../../configuration/project/reports-layout';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, type CheckResult } from '../../../model/check';
import { projectLocale } from '../../../configuration/project/run-config';
import { readSequenceDiagnosis } from '../../../model/sequence/sequence-diagnosis-reader';
import { renderReportV2 } from '../../../report/pages/run-report/document/render-report';
import type { HeldSystems } from '../../../model/facts/run/held-systems';
import { readRunAssets, readRunFile, readRunHeldSystems } from '../../../model/facts/run/run-file';
import { opensBrowserByItself } from '../run/run-serving';
import { reportScopeLine, type IncludedRun, type ReferenceRun } from '../check/report-lines';
import { servedRunOfLaunch } from './served-run';
import { pathFromHome, shownPath } from '../../../configuration/project/shown-path';
import { namesOf } from '../../../workspace/registry/identity/project-identity';
import { projectFolderOf, projectName } from '../../../workspace/registry/project-name';
import { machineStore, machineStoreIsNewer } from '../../../workspace/history/run-history';
import { partialBannerOf } from '../../../report/pages/run-report/document/reference-report';
import { RunRepository } from '../../../workspace/history/run-repository';
import { registryAllowed } from '../../../workspace/registry/registration';
import { launchOf } from '../../../workspace/registry/project-launch';
import { serveProject } from '../../server/serve-project';
import { describeProblem } from '../commands/config-command';
import { servedPort } from '../../../configuration/user/user-settings';
import { hubDependencies, reportSettings } from '../hub-dependencies';
import { writeOutput, integrationRootOf, httpRoutesInput, routesNotice, refusalToRead } from '../options';
import { runDateText, spokenRunDate } from './run-date';
import type { ReportOptions } from './report-options';
import { CommandContext } from '../command-context';

export function runReportCommand({ sources, routes, ...options }: ReportOptions, { command, console, translate, browser, settings, projects }: CommandContext): ExitCode | Promise<ExitCode> {
  const analyse = (heldSystems?: HeldSystems): CheckResult => check({ root: integrationRootOf(sources), features: sources.features, steps: sources.steps, heldSystems });

  const result = analyse();

  const refusal = refusalToRead({ command, sources, fromRun: options.fromRun }, result, console, translate);
  if (refusal !== undefined) return refusal;

  const http = httpRoutesInput(sources, routes, routesNotice(console, translate), result);

  // Resolved from the current directory: a file the shell names, not the analysis root.
  const runPath = options.fromRun ?? ReportsLayout.ofRun(process.cwd(), sources.reports, loadRunConfig(process.cwd()).reports).runFile;
  const project = { name: projectName(sources.root), path: projectFolderOf(sources.root) };
  const names = namesOf(project);

  const readRun = (): LastRun => lastRunIn(path.resolve(runPath));

  const locale = projectLocale(process.cwd(), process.env);
  const sequenceDiagnosis = (): ReturnType<typeof readSequenceDiagnosis> => readSequenceDiagnosis({ projectPath: process.cwd(), runFile: path.resolve(runPath) });
  // A written page travels: the settings file is named from the home folder, as the run's page names it.
  const writtenSettings = { ...reportSettings(settings), file: pathFromHome(settings.file) };
  const analysisView = (): string => renderReportV2(analyse(), sources.root, http, undefined, undefined, locale, { names, settings: writtenSettings, sequenceDiagnosis: sequenceDiagnosis() });
  // The run read is the clone's last, a partial one too: its report says so.
  const store = registryAllowed(projects.env) ? machineStore(projects) : undefined;
  if (machineStoreIsNewer(projects)) console.err(translate('report.storeNewer'));
  const lastRuns = (): RunRepository => RunRepository.ofClone(project, path.resolve(runPath), store);
  const executionView = (): string => {
    const { runs, assets, heldSystems } = readRun();
    const partialRun = partialBannerOf(lastRuns());
    return renderReportV2(analyse(heldSystems), sources.root, http, runs, assets, locale, { names, settings: writtenSettings, sequenceDiagnosis: sequenceDiagnosis(), ...(partialRun !== undefined ? { partialRun } : {}) });
  };

  // `--out`: a static page, the last run if there is one, otherwise the analysis; no run button in it.
  // `--analyse` writes the analysis alone: a page announced "without a run" must not embed one.
  // What the page holds, said before where it is: a run, from when, or the analysis alone.
  const playedAtOf = (at: Date): string => spokenRunDate(at, locale);
  const includedRun = (): IncludedRun | undefined => {
    const { runs } = readRun();
    if (options.analyse || runs === undefined) return undefined;
    return { playedAt: runDateText(runs, path.resolve(runPath), locale), runs };
  };
  const scope = { featureFiles: result.featureFiles, scenarios: result.models.length, steps: result.steps, actions: result.actions.length };
  const scopeLine = (): string => reportScopeLine(scope, includedRun(), translate);

  if (options.out !== undefined) {
    const destination = writeOutput(options.out, !options.analyse && readRun().hasRun ? executionView() : analysisView());
    console.out(scopeLine());
    console.out(translate('report.written', { path: shownPath(destination) }));
    if (options.open) browser.open(pathToFileURL(destination).href);
    return 0;
  }

  // Served on the one server: the project's home page, or the view `--analyse`/`--execution` names.
  const port = servedPort(options.port, settings.read().settings);
  if (typeof port !== 'number') {
    console.err(describeProblem(port, translate));
    return EXIT_CODE.refused;
  }
  const page = options.analyse ? 'analyse' : options.execution ? 'execution' : 'home';
  const launch = launchOf(process.cwd(), { ...sources, ...routes });
  const servedRun = (): IncludedRun | ReferenceRun | undefined => (options.analyse ? undefined : (servedRunOfLaunch(launch, store, playedAtOf) ?? includedRun()));
  return serveProject(
    launch,
    page,
    opensBrowserByItself(process.env, process.stdout.isTTY === true),
    hubDependencies(port, browser, settings, projects, translate, console, (url) =>
      console.out([reportScopeLine(scope, servedRun(), translate), `▶ ${url}   ${translate('cli.servedHint')}`].join('\n')),
    ),
  ).then(() => 0);
}

interface LastRun {
  readonly hasRun: boolean;
  readonly runs: ReturnType<typeof readRunFile> | undefined;
  readonly assets: ReturnType<typeof readRunAssets>;
  readonly heldSystems: HeldSystems | undefined;
}

// Read again at each request: a run started from the page rewrites it, and a refresh must show the fresh one.
function lastRunIn(runFile: string): LastRun {
  if (!fs.existsSync(runFile)) return { hasRun: false, runs: undefined, assets: undefined, heldSystems: undefined };
  return { hasRun: true, runs: readRunFile(runFile), assets: readRunAssets(runFile), heldSystems: readRunHeldSystems(runFile) };
}
