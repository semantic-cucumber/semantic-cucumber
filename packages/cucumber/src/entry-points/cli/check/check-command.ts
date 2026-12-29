import { EXIT_CODE, type ExitCode } from '../exit-code';
import path from 'node:path';
import { ReportsLayout } from '../../../configuration/project/reports-layout';
import { check } from '../../../model/check';
import type { MessageKey, Translate } from '../../../i18n';
import { reportCheck, type CheckWarning } from './check-report';
import { refusedByCheck } from './check-refusals';
import { gitRunner } from '../../../workspace/history/git-run';
import { checkNotes, initFileNote, otherAddressNote } from './check-notes';
import { describeUnknownKeys } from '../../../configuration/project/schema/configuration-problems';
import { loadRunConfig, mountPointsOf, projectLocale, unknownConfigurationKeys } from '../../../configuration/project/run-config';
import { testsLoadedWarning, unloadedSemanticsWarning } from '../run/semantics-loading';
import { refreshedSemanticTypesLine, semanticTypesProblem } from '../commands/types-command';
import { integrationRootOf, nothingAnalysed } from '../options';
import type { CheckOptions } from './check-options';
import { CommandContext } from '../command-context';
import { undeclaredIdOf } from '../../../workspace/registry/identity/project-identity';
import { projectFolderOf, projectName } from '../../../workspace/registry/project-name';
import { domainTagKeysWarning } from './domain-tag-keys-warning';
import { routesTaggedElsewhereInCheck, routesTaggedElsewhereWarning } from './routes-tagged-elsewhere-warning';
import { refusedDeclarations, refusedStacks, type RefusedDeclaration } from '../refused-declarations';

export function runCheckCommand({ sources, strict }: CheckOptions, { command, console, translate, projects }: CommandContext): ExitCode {
  const analysedRoot = integrationRootOf(sources);
  const config = loadRunConfig(process.cwd());
  const derivedId = undeclaredIdOf(analysedRoot);
  const project = { path: projectFolderOf(analysedRoot), name: projectName(analysedRoot) };
  const refused = [...refusedDeclarations(config, translate, derivedId), ...refusedStacks(config)];
  const result = check({ root: analysedRoot, features: sources.features, steps: sources.steps, mountPoints: mountPointsOf(config) });

  // Nothing analysed is not « nothing to report »: announcing it as a success would be a false green.
  if (result.featureFiles === 0) {
    if (refused.length > 0) {
      console.err(refused.map(({ refusal }) => refusal).join('\n'));
      return EXIT_CODE.refused;
    }
    console.err(nothingAnalysed(command, sources, translate));
    return EXIT_CODE.nothingToTest;
  }

  // Said before the closing line, and counted in it: printed after it, they were missed.
  // Strict writes nothing: in CI, a file behind init.ts is the commit's fault, not one to mend in passing.
  const typesDrift = strict ? semanticTypesProblem(path.resolve(sources.root), translate) : undefined;
  const typesRefreshed = strict ? undefined : refreshedSemanticTypesLine(path.resolve(sources.root), translate);
  if (typesRefreshed !== undefined) console.out(typesRefreshed);
  const unloadedSemantics = unloadedSemanticsWarning(path.resolve(sources.root), translate);
  const testsLoaded = testsLoadedWarning(path.resolve(sources.root), translate);
  const runFile = ReportsLayout.ofRun(process.cwd(), sources.reports, config.reports).runFile;
  const unreadKeys = unknownConfigurationKeys(process.cwd());
  const notes = {
    ...checkNotes(result, { runFile, locale: projectLocale(process.cwd(), process.env) }, translate),
    ...initFileNote(result, analysedRoot),
    ...otherAddressNote(project, projects, gitRunner(project.path)),
    ...(config.project === undefined && project.path === process.cwd() ? { undeclaredId: derivedId } : {}),
    strict,
    refusedConfiguration: refused.length > 0,
  };
  const domainTagKeys = domainTagKeysWarning([...new Set(result.models.map((model) => model.feature))], projectName(sources.root), config.domainTags ?? {}, translate);
  const taggedElsewhere = routesTaggedElsewhereWarning(routesTaggedElsewhereInCheck(result, sources.root, projectName(sources.root)), translate);
  const report = reportCheck(
    result,
    translate,
    [
      ...(typesDrift === undefined ? [] : [{ text: typesDrift, summary: translate('check.problem.typesDrift') }]),
      ...(unloadedSemantics === undefined ? [] : [{ text: unloadedSemantics, summary: translate('check.problem.unloadedSemantics') }]),
      ...(testsLoaded === undefined ? [] : [{ text: testsLoaded, summary: translate('check.problem.semanticsLoadsTests') }]),
      ...(unreadKeys.length === 0 ? [] : [{ text: describeUnknownKeys(unreadKeys, translate), summary: translate('configuration.unknownKeys.summary', { count: unreadKeys.length }) }]),
      ...(domainTagKeys === undefined ? [] : [domainTagKeys]),
      ...(taggedElsewhere === undefined ? [] : [taggedElsewhere]),
      ...refused.flatMap((declaration) => refusedDeclarationWarning(declaration, translate)),
    ],
    notes,
  );
  console.out(report.text);
  if (refused.length > 0) return EXIT_CODE.refused;
  if (refusedByCheck(result)) return EXIT_CODE.projectAtFault;
  return strict && report.problems > 0 ? EXIT_CODE.projectAtFault : 0;
}

// The analysis found the mount points no run can read, and its own problems say them.
function refusedDeclarationWarning({ declares, refusal }: RefusedDeclaration, translate: Translate<MessageKey>): CheckWarning[] {
  return declares === 'mountPoints' ? [] : [{ text: refusal, summary: translate(`check.problem.refused.${declares}`) }];
}
