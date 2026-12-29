import { describedFailure } from '../described-failure';
import { OtherFormat } from '../../../support/failures/other-format';
import { defaultWayByScenario } from '../../../model/judgements/project/coverage/way-coverage';
import { isFrontCorpus } from '../../../model/judgements/project/front-facet';
import fs from 'node:fs';
import path from 'node:path';
import { posixPath } from '../../../support/posix-path';
import type { MessageKey, Translate } from '../../../i18n';
import type { CheckResult } from '../../../model/check';
import { buildReportModel } from '../../../model/judgements/project/model';
import { readRunFile } from '../../../model/facts/run/run-file';
import type { CheckNotes } from './check-report';
import type { GitRun } from '../../../workspace/history/git-run';
import { readableStore } from '../../../workspace/history/project-store';
import { machineStoreRoot } from '../../../workspace/history/run-history';
import type { NamedProjectFolder } from '../../../workspace/registry/identity/project-identity';
import { projectAtAnotherAddress } from '../../../workspace/registry/identity/copied-identity';
import { originOf } from '../../../workspace/registry/identity/project-origin';
import { registryAllowed } from '../../../workspace/registry/registration';
import type { ProjectsAccess } from '../../../workspace/registry/user-registry';
import { severalWhenPlacesOf } from '../../../model/judgements/project/migration/several-when';
import { scenariosToMigrate } from '../../../model/judgements/project/migration/scenarios-to-migrate';
import { runDateText } from '../report/run-date';
import { describeLastRun } from '../run/last-run-findings';
import { lastRunFindings } from '../../../model/judgements/project/run/gaps/last-run-findings';
import { useCasesOfTheModel } from '../../../model/judgements/project/run/gaps/unverified-effects-by-use-case';
import { someStepsEscapeTheFindings } from '../../../model/judgements/project/migration/judged-scope';
import { effectsScopeOf } from '../../../model/judgements/project/run/effects-scope';

/** Where `check` finds the last run, and how it dates it for the reader. */
export interface LastRunSource {
  readonly runFile: string;
  readonly locale: string;
}

/**
 * The notes of `check`: what the model knows beyond the analysis — systems nobody measures, scenarios not
 * migrated — and what the last run showed, if one left its trace. A damaged trace counts as no run, one of another
 * version is said: a note is never worth failing the analysis.
 */
export function checkNotes(result: CheckResult, source: LastRunSource, translate: Translate<MessageKey>): CheckNotes {
  const { runs, refused } = readLastRun(source.runFile);
  const model = buildReportModel(result, { runs });
  return {
    unmeasuredSystems: model.systems.filter((system) => !system.observed).map((system) => system.name),
    ...(model.incompleteness === undefined || model.incompleteness === null ? {} : { toMigrate: scenariosToMigrate(model.incompleteness) }),
    severalActs: severalWhenPlacesOf(result.models, model.incompleteness),
    severalActsOnAFront: isFrontCorpus(model.pages ?? []),
    ...(refused === undefined ? {} : { lastRun: [translate('check.lastRun.notRead', { reason: describedFailure(refused, translate) ?? refused.message })] }),
    ...(runs === undefined ? {} : { lastRun: describeLastRun(lastRunFindings(runs, model.scopeFindings, defaultWayByScenario(model.scenarios), useCasesOfTheModel(model)), runDateText(runs, source.runFile, source.locale), translate, effectsScopeOf(runs), someStepsEscapeTheFindings(model.corpus)) }),
  };
}

/** The project at another address whose id this one bears, as the store of this machine knows it. */
export function otherAddressNote(project: NamedProjectFolder, access: ProjectsAccess, git: GitRun): Pick<CheckNotes, 'otherAddress'> {
  const store = registryAllowed(access.env) ? readableStore(machineStoreRoot(access)) : undefined;
  const other = store === undefined ? undefined : projectAtAnotherAddress(store, project, () => originOf(git));
  return other === undefined ? {} : { otherAddress: { name: other.name, repository: [other.repository ?? '–', other.pathInRepository].filter((part) => part !== undefined && part !== '').join(', ') } };
}

export function initFileNote(result: CheckResult, analysedRoot: string): Pick<CheckNotes, 'initFile'> {
  const initFile = result.editor.infra?.initFile;
  return initFile === undefined ? {} : { initFile: posixPath(path.relative(analysedRoot, initFile)) };
}

function readLastRun(runFile: string): { readonly runs?: ReturnType<typeof readRunFile>; readonly refused?: OtherFormat } {
  if (!fs.existsSync(runFile)) return {};
  try {
    return { runs: readRunFile(runFile) };
  } catch (error) {
    return error instanceof OtherFormat ? { refused: error } : {};
  }
}
