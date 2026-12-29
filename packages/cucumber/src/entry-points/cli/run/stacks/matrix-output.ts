import fs from 'node:fs';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { shownPath } from '../../../../configuration/project/shown-path';
import { userSettingsFile } from '../../../../configuration/user/user-settings-access';
import type { CheckResult } from '../../../../model/check';
import type { ScenarioRun } from '../../../../model/facts/run/execution';
import type { HeldSystems } from '../../../../model/facts/run/held-systems';
import { readRunAssets, readRunFile, readRunProvenance, writeRunFile, type RunProvenance } from '../../../../model/facts/run/run-file';
import { endRun } from '../../../../report/generation/run-end';
import { projectName } from '../../../../workspace/registry/project-name';
import type { ReportsLayout } from '../../../../configuration/project/reports-layout';
import { renderRunPage } from '../../../formatters/run-page';
import { reportSettings } from '../../hub-dependencies';
import { httpRoutesInput } from '../../options';
import type { RunOptions } from '../run-options';
import type { RunContext } from '../play/run-context';
import { announceRunEnd } from '../run-configuration';
import { mergeStackRuns, type StackRun } from './run-matrix';

interface MergedRun {
  readonly runs: ScenarioRun[];
  readonly assets?: Adapters.ReplayAssets;
  readonly provenance: RunProvenance;
  readonly heldSystems?: HeldSystems;
}

export function writeMergedRun(played: readonly StackRun[], reports: ReportsLayout): MergedRun {
  const merged = mergeStackRuns(played);
  writeRunFile(reports.runFile, merged.runs, { assets: merged.assets, provenance: merged.provenance, heldSystems: merged.heldSystems, testRunHookFailed: played.some((run) => run.testRunHookFailed) });
  return merged;
}

/** A matrix's own model, from the runs of its stacks merged: each stack's run already joined the history. */
export function writeMatrixModel(base: string, reports: ReportsLayout, analysis: CheckResult, context: RunContext, keepsSuiteModel: boolean): void {
  const { options, console, translate } = context;
  const { runFile } = reports;
  if (!fs.existsSync(runFile) || keepsSuiteModel) {
    announceRunEnd({ base, reports, analysis, keepsSuiteModel }, options, console, translate);
    return;
  }
  if (analysis.featureFiles === 0) {
    console.err(translate('run.analysisSawNoFeature', { root: shownPath(base) }));
    return;
  }
  const routes = httpRoutesInput(options.sources, options.routes, () => undefined, analysis);
  endRun({
    cwd: process.cwd(),
    root: base,
    project: projectName(base),
    runFile,
    analysis,
    runs: readRunFile(runFile),
    ...(routes !== undefined ? { routes } : {}),
    provenance: readRunProvenance(runFile),
    replayAssets: readRunAssets(runFile),
    history: { kind: 'decided', stack: undefined },
  });
  announceRunEnd({ base, reports, analysis, keepsSuiteModel: false }, options, console, translate);
}

export function writeMatrixReport(base: string, reports: ReportsLayout, merged: MergedRun, analysis: CheckResult, options: RunOptions): string {
  const settings = reportSettings(userSettingsFile());
  const html = renderRunPage({
    cwd: process.cwd(),
    root: base,
    analysis,
    routes: httpRoutesInput(options.sources, options.routes, () => undefined, analysis),
    runs: merged.runs,
    replayAssets: merged.assets,
    runFile: reports.runFile,
    settingsFile: settings.file,
    port: settings.port,
  });
  fs.writeFileSync(reports.page, html);
  return reports.page;
}
