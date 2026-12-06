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
import { severalWhenPlacesOf } from '../../../model/judgements/project/migration/several-when';
import { scenariosToMigrate } from '../../../model/judgements/project/migration/scenarios-to-migrate';
import { describeLastRun } from '../run/last-run-findings';
import { lastRunFindings } from '../../../model/judgements/project/run/last-run-findings';
import { someStepsEscapeTheFindings } from '../../../model/judgements/project/migration/judged-scope';
import { effectsScopeOf } from '../../../model/judgements/project/run/effects-scope';

/** Where `check` finds the last run, and how it dates it for the reader. */
export interface LastRunSource {
  readonly runFile: string;
  readonly locale: string;
}

/**
 * The notes of `check`: what the model knows beyond the analysis — systems nobody measures, scenarios not
 * migrated — and what the last run showed, if one left its trace. An unreadable trace counts as no run: a note is
 * never worth failing the analysis.
 */
export function checkNotes(result: CheckResult, source: LastRunSource, translate: Translate<MessageKey>): CheckNotes {
  const runs = readLastRun(source.runFile);
  const model = buildReportModel(result, { runs });
  const playedAt = (): string =>
    new Intl.DateTimeFormat(source.locale, { dateStyle: 'short', timeStyle: 'short' }).format(fs.statSync(source.runFile).mtime);
  return {
    unmeasuredSystems: model.systems.filter((system) => !system.observed).map((system) => system.name),
    ...(model.incompleteness === undefined || model.incompleteness === null ? {} : { toMigrate: scenariosToMigrate(model.incompleteness) }),
    severalActs: severalWhenPlacesOf(result.models, model.incompleteness),
    severalActsOnAFront: isFrontCorpus(model.pages ?? []),
    ...(runs === undefined ? {} : { lastRun: describeLastRun(lastRunFindings(runs, model.scopeFindings, defaultWayByScenario(model.scenarios)), playedAt(), translate, effectsScopeOf(runs), someStepsEscapeTheFindings(model.corpus)) }),
  };
}

export function initFileNote(result: CheckResult, analysedRoot: string): Pick<CheckNotes, 'initFile'> {
  const initFile = result.editor.infra?.initFile;
  return initFile === undefined ? {} : { initFile: posixPath(path.relative(analysedRoot, initFile)) };
}

function readLastRun(runFile: string): ReturnType<typeof readRunFile> | undefined {
  if (!fs.existsSync(runFile)) return undefined;
  try {
    return readRunFile(runFile);
  } catch {
    return undefined;
  }
}
