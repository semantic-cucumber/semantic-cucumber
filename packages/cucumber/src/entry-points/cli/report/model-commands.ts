import { EXIT_CODE, type ExitCode } from '../exit-code';
import fs from 'node:fs';
import { loadRunConfig } from '../../../configuration/project/run-config';
import { ReportsLayout } from '../../../configuration/project/reports-layout';
import path from 'node:path';
import { check } from '../../../model/check';
import type { MessageKey, Translate } from '../../../i18n';
import { readRunAssets, readRunFile, readRunHeldSystems, readRunProvenance } from '../../../model/facts/run/run-file';
import { persistedModelOf } from '../../../model/facts/run/persisted-model';
import { frozenFactsOf, playedBy, readReportModelFile, suiteFolderOf, shownAs } from '../../../model/facts/run/frozen-model';
import type { ReportModel } from '../../../model/judgements/project/model';
import { linkReports, type CrossServiceEdge } from '../../../model/facts/project/cross-service';
import { projectDeclaredIn } from '../../../workspace/registry/identity/declared-project';
import { projectFolderOf, projectName } from '../../../workspace/registry/project-name';
import { writeOutput, integrationRootOf, httpRoutesInput, routesNotice, refusalToRead } from '../options';
import type { LinkOptions, ModelOptions } from './report-options';
import { CommandContext } from '../command-context';

/** « service A —[event]→ service B (n scenarios) »: producer to consumer, labelled by the event `id`. */
function formatEdges(edges: readonly CrossServiceEdge[], translate: Translate<MessageKey>): string {
  if (edges.length === 0) return translate('link.none');

  return edges
    .map((edge) => translate('link.edge', { from: edge.fromService, event: edge.eventId, to: edge.toService, count: edge.toScenarios }))
    .join('\n');
}

export function runModelCommand(options: ModelOptions, { command, console, translate }: CommandContext): ExitCode {
  const { sources, routes } = options;
  const runPath = options.fromRun ?? ReportsLayout.ofRun(process.cwd(), sources.reports, loadRunConfig(process.cwd()).reports).runFile;
  const hasRun = fs.existsSync(path.resolve(runPath));
  const heldSystems = hasRun ? readRunHeldSystems(path.resolve(runPath)) : undefined;
  const result = check({ root: integrationRootOf(sources), features: sources.features, steps: sources.steps, heldSystems });
  const refusal = refusalToRead({ command, sources, fromRun: options.fromRun }, result, console, translate);
  if (refusal !== undefined) return refusal;

  const execution = hasRun ? readRunFile(path.resolve(runPath)) : undefined;
  const replayAssets = hasRun ? readRunAssets(path.resolve(runPath)) : undefined;
  const facts = shownAs(projectDeclaredIn(projectFolderOf(sources.root))?.name, frozenFactsOf(projectName(sources.root), result, execution, httpRoutesInput(sources, routes, routesNotice(console, translate), result), replayAssets));
  const json = JSON.stringify(persistedModelOf({ ...playedBy(hasRun ? readRunProvenance(path.resolve(runPath)) : {}, facts), suiteFolder: suiteFolderOf(process.cwd(), integrationRootOf(sources)) }));

  if (options.out !== undefined) {
    const destination = writeOutput(options.out, json);
    console.out(destination);
  } else {
    console.out(json);
  }
  return 0;
}

export function runLinkCommand(options: LinkOptions, { console, translate }: CommandContext): ExitCode {
  const { files } = options;
  if (files.length < 2) {
    console.err(`${translate('cli.usageLink')}\n${translate('cli.seeHelp')}`);
    return EXIT_CODE.refused;
  }

  const models: ReportModel[] = [];
  for (const file of files) {
    const target = path.resolve(file);
    if (!fs.existsSync(target)) {
      console.err(translate('cli.fileNotFound', { path: target }));
      return EXIT_CODE.refused;
    }
    models.push(readReportModelFile(target));
  }

  const edges = linkReports(models);
  console.out(options.pretty ? formatEdges(edges, translate) : JSON.stringify(edges, null, 2));
  return 0;
}
