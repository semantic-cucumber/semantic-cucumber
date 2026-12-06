import path from 'node:path';
import { ReportsLayout } from '../../../configuration/project/reports-layout';
import { check } from '../../../model/check';
import { reportCheck } from './check-report';
import { refusedByCheck } from './check-refusals';
import { checkNotes, initFileNote } from './check-notes';
import { loadRunConfig, mountPointsOf, projectLocale } from '../../../configuration/project/run-config';
import { testsLoadedWarning, unloadedSemanticsWarning } from '../run/semantics-loading';
import { refreshedSemanticTypesLine, semanticTypesProblem } from '../commands/types-command';
import { integrationRootOf, nothingAnalysed } from '../options';
import type { CheckOptions } from './check-options';
import { CommandContext } from '../command-context';
import { projectName } from '../../../workspace/registry/project-name';
import { domainTagKeysWarning } from './domain-tag-keys-warning';
import { routesTaggedElsewhereInCheck, routesTaggedElsewhereWarning } from './routes-tagged-elsewhere-warning';
import { describeSecretNameProblems } from '../../../configuration/project/secret-names';
import { secretNameProblems } from '@semantic-cucumber/system/internal';

export function runCheckCommand({ sources, strict }: CheckOptions, { command, console, translate }: CommandContext): number {
  const analysedRoot = integrationRootOf(sources);
  const result = check({ root: analysedRoot, features: sources.features, steps: sources.steps, mountPoints: mountPointsOf(loadRunConfig(process.cwd())) });

  // Nothing analysed is not « nothing to report »: announcing it as a success would be a false green.
  if (result.featureFiles === 0) {
    console.err(nothingAnalysed(command, sources, translate));
    return 1;
  }

  // Said before the closing line, and counted in it: printed after it, they were missed.
  // Strict writes nothing: in CI, a file behind init.ts is the commit's fault, not one to mend in passing.
  const typesDrift = strict ? semanticTypesProblem(path.resolve(sources.root), translate) : undefined;
  const typesRefreshed = strict ? undefined : refreshedSemanticTypesLine(path.resolve(sources.root), translate);
  if (typesRefreshed !== undefined) console.out(typesRefreshed);
  const unloadedSemantics = unloadedSemanticsWarning(path.resolve(sources.root), translate);
  const testsLoaded = testsLoadedWarning(path.resolve(sources.root), translate);
  const runFile = ReportsLayout.ofRun(process.cwd(), sources.reports, loadRunConfig(process.cwd()).reports).runFile;
  const refusedSecretNames = secretNameProblems(loadRunConfig(process.cwd()).secrets);
  const notes = { ...checkNotes(result, { runFile, locale: projectLocale(process.cwd(), process.env) }, translate), ...initFileNote(result, analysedRoot), strict, refusedConfiguration: refusedSecretNames.length > 0 };
  const domainTagKeys = domainTagKeysWarning([...new Set(result.models.map((model) => model.feature))], projectName(sources.root), loadRunConfig(process.cwd()).domainTags ?? {}, translate);
  const taggedElsewhere = routesTaggedElsewhereWarning(routesTaggedElsewhereInCheck(result, sources.root, projectName(sources.root)), translate);
  const report = reportCheck(
    result,
    translate,
    [
      ...(typesDrift === undefined ? [] : [{ text: typesDrift, summary: translate('check.problem.typesDrift') }]),
      ...(unloadedSemantics === undefined ? [] : [{ text: unloadedSemantics, summary: translate('check.problem.unloadedSemantics') }]),
      ...(testsLoaded === undefined ? [] : [{ text: testsLoaded, summary: translate('check.problem.semanticsLoadsTests') }]),
      ...(domainTagKeys === undefined ? [] : [domainTagKeys]),
      ...(taggedElsewhere === undefined ? [] : [taggedElsewhere]),
      ...(refusedSecretNames.length === 0 ? [] : [{ text: describeSecretNameProblems(refusedSecretNames, translate).join('\n'), summary: translate('check.problem.secretNames', { count: refusedSecretNames.length }) }]),
    ],
    notes,
  );
  console.out(report.text);
  if (refusedByCheck(result) || refusedSecretNames.length > 0) return 1;
  return strict && report.problems > 0 ? 1 : 0;
}
