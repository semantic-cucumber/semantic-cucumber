import fs from 'node:fs';
import { loadRunConfig } from '../../../configuration/project/run-config';
import { ReportsLayout } from '../../../configuration/project/reports-layout';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, type CheckResult } from '../../../model/check';
import { projectLocale } from '../../../configuration/project/run-config';
import { readSequenceDiagnosis } from '../../../model/sequence/sequence-diagnosis-reader';
import { renderReportV2 } from '../../../report/pages/run-report/document/render-report';
import { readRunAssets, readRunFile } from '../../../model/facts/run/run-file';
import { opensBrowserByItself } from '../run/run-serving';
import { reportScopeLine, type IncludedRun, type ReferenceRun } from '../check/report-lines';
import { servedRunOfLaunch } from './served-run';
import { pathFromHome, shownPath } from '../../../configuration/project/shown-path';
import { projectName } from '../../../workspace/registry/project-name';
import { machineStore } from '../../../workspace/history/run-history';
import { partialBannerOf } from '../../../report/pages/run-report/document/reference-report';
import { RunRepository } from '../../../workspace/history/run-repository';
import { registryAllowed } from '../../../workspace/registry/registration';
import { launchOf } from '../../../workspace/registry/project-launch';
import { serveProject } from '../../server/serve-project';
import { describeProblem } from '../commands/config-command';
import { servedPort } from '../../../configuration/user/user-settings';
import { hubDependencies, reportSettings } from '../hub-dependencies';
import { writeOutput, integrationRootOf, httpRoutesInput, routesNotice, nothingAnalysed } from '../options';
import type { ReportOptions } from './report-options';
import { CommandContext } from '../command-context';

export function runReportCommand({ sources, routes, ...options }: ReportOptions, { command, console, translate, browser, settings, projects }: CommandContext): number | Promise<number> {
  const analyse = (): CheckResult => check({ root: integrationRootOf(sources), features: sources.features, steps: sources.steps });

  const result = analyse();

  if (result.featureFiles === 0) {
    console.err(nothingAnalysed(command, sources, translate));
    return 1;
  }

  const http = httpRoutesInput(sources, routes, routesNotice(console, translate), result);

  // Resolved from the current directory: a file the shell names, not the analysis root.
  const runPath = options.fromRun ?? ReportsLayout.ofRun(process.cwd(), sources.reports, loadRunConfig(process.cwd()).reports).runFile;
  const project = projectName(sources.root);

  // Read again at each request: a run started from the page rewrites it, and a refresh must show the fresh one.
  const readRun = (): {
    hasRun: boolean;
    runs: ReturnType<typeof readRunFile> | undefined;
    assets: ReturnType<typeof readRunAssets>;
  } => {
    const hasRun = fs.existsSync(path.resolve(runPath));
    return {
      hasRun,
      runs: hasRun ? readRunFile(path.resolve(runPath)) : undefined,
      assets: hasRun ? readRunAssets(path.resolve(runPath)) : undefined,
    };
  };

  const locale = projectLocale(process.cwd(), process.env);
  const sequenceDiagnosis = (): ReturnType<typeof readSequenceDiagnosis> => readSequenceDiagnosis({ projectPath: process.cwd(), runFile: path.resolve(runPath) });
  // A written page travels: the settings file is named from the home folder, as the run's page names it.
  const writtenSettings = { ...reportSettings(settings), file: pathFromHome(settings.file) };
  const analysisView = (): string => renderReportV2(analyse(), sources.root, http, undefined, undefined, locale, { settings: writtenSettings, sequenceDiagnosis: sequenceDiagnosis() });
  // The run read is the clone's last, a partial one too: its report says so.
  const store = registryAllowed(projects.env) ? machineStore(projects) : undefined;
  const lastRuns = (): RunRepository => RunRepository.ofClone({ name: project, path: process.cwd() }, path.resolve(runPath), store);
  const executionView = (): string => {
    const { runs, assets } = readRun();
    const partialRun = partialBannerOf(lastRuns());
    return renderReportV2(analyse(), sources.root, http, runs, assets, locale, { settings: writtenSettings, sequenceDiagnosis: sequenceDiagnosis(), ...(partialRun !== undefined ? { partialRun } : {}) });
  };

  // `--out`: a static page, the last run if there is one, otherwise the analysis; no run button in it.
  // `--analyse` writes the analysis alone: a page announced "without a run" must not embed one.
  // What the page holds, said before where it is: a run, from when, or the analysis alone.
  const playedAtOf = (at: Date): string => new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(at);
  const includedRun = (): IncludedRun | undefined => {
    const { runs } = readRun();
    if (options.analyse || runs === undefined) return undefined;
    return { playedAt: playedAtOf(fs.statSync(path.resolve(runPath)).mtime), runs };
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
    return 1;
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
