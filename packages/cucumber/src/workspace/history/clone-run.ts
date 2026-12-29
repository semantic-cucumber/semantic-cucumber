import fs from 'node:fs';
import { latestEndOf, runKey, type ScenarioRun } from '../../model/facts/run/execution';
import { runsWrittenIn } from '../../model/facts/run/run-file';
import { frozenRunDate, readFrozenModel, type CloneFiles, type FrozenFiles } from '../../model/judgements/project/project-glance';
import { interruptionOf, playedScenariosOf, playedTheWholeSuite, type Interruption, type PlayedGlimpse, type PlayedScenarios } from '../../model/judgements/project/run/played-scenarios';
import { versionedReading } from '../../support/files/versioned-reading';

/** The last run a clone's files hold: that of its model, or the one its run file was left by since. */
export interface CloneRun {
  readonly files: CloneFiles;
  /** None when the files hold no run, or tell nothing of when it was. */
  readonly at?: Date;
  /** It played the whole suite, as far as its files say. */
  readonly whole: boolean;
  readonly stacks: readonly string[];
  /** The model of the whole suite a narrowed run kept beside its own run file: the last complete run. */
  readonly suiteModelKept?: FrozenFiles;
  readonly played: PlayedScenarios;
  readonly interrupted?: Interruption;
}

/** What a run file says of its run, without its replays nor its messages: a server keeps it for each project. */
interface WrittenRun {
  readonly at?: Date;
  readonly stacks: readonly string[];
  /** The scenarios it played, each once whatever its stacks and ways. */
  readonly played: number;
  readonly execution: NonNullable<PlayedGlimpse['execution']>;
}

/**
 * The run a clone's files hold, told from what they say and never from their dates on the disk, which a git clone or
 * a copy sets. A run narrowed inside the suite's reports rewrites the run file and keeps the suite's model: the run
 * file and the model hold the same run when it ended at the same time. None without either file.
 */
export function cloneRunOf(files: CloneFiles): CloneRun | undefined {
  const written = writtenRunIn(files.run);
  if (written === undefined && !fs.existsSync(files.model)) return undefined;
  const model = readFrozenModel(files) as PlayedGlimpse | undefined;
  const modelAt = frozenRunDate(files);
  const isAnotherRun = written?.at !== undefined && model !== undefined && written.at.getTime() !== modelAt?.getTime();
  const keptAModel = isAnotherRun && modelAt !== undefined;
  const read = isAnotherRun ? { ...model, execution: written.execution } : (model ?? {});
  const at = isAnotherRun || model === undefined ? written?.at : modelAt;
  const interrupted = interruptionOf(read);
  return {
    files,
    ...(at === undefined ? {} : { at }),
    // Beside the model of another run, the run file has no model of its own: the figures shown are not its.
    whole: !keptAModel && playedTheWholeSuite(read),
    stacks: written?.stacks ?? [],
    ...(keptAModel && modelPlayedPart(files) === false ? { suiteModelKept: { ...files, at: modelAt } } : {}),
    played: { played: isAnotherRun ? written.played : (playedScenariosOf(read)?.played ?? 0), total: model?.scenarios?.length ?? 0 },
    ...(interrupted === undefined ? {} : { interrupted }),
  };
}

// The server's pages ask it of every project several times each: a file, megabytes long, is read again only once it changed.
const writtenRunIn = versionedReading((file): WrittenRun | undefined => {
  try {
    const runs = runsWrittenIn(file);
    return runs === undefined ? undefined : writtenRunOf(runs);
  } catch {
    return undefined;
  }
});

function writtenRunOf(runs: readonly ScenarioRun[]): WrittenRun {
  const end = latestEndOf(runs);
  const narrowed = runs.find((run) => run.suitePlayed !== undefined && run.suitePlayed !== 'whole')?.suitePlayed;
  return {
    ...(end === undefined ? {} : { at: new Date(end) }),
    stacks: [...new Set(runs.flatMap((run) => (run.stack === undefined || run.stack === '' ? [] : [run.stack])))],
    played: new Set(runs.map((run) => `${run.feature}:${String(run.line)}`)).size,
    execution: {
      ...(narrowed === undefined ? {} : { suitePlayed: narrowed }),
      byScenario: Object.fromEntries(runs.map((run) => [runKey(run), run.notStarted === true ? { notStarted: true } : {}])),
    },
  };
}

const playedParts = versionedReading((_model, files: FrozenFiles): boolean | undefined => {
  const model = (readFrozenModel(files) ?? {}) as PlayedGlimpse;
  return model.execution?.byScenario === undefined ? undefined : !playedTheWholeSuite(model);
});

/**
 * Whether the run of a frozen model did not stand for the whole suite: it played part of it, or Cucumber stopped it before
 * some scenarios; unknown when the model holds no run or cannot be read.
 */
export function modelPlayedPart(files: FrozenFiles): boolean | undefined {
  return playedParts(files.model, files);
}
