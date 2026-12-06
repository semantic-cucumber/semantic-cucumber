import fs from 'node:fs';
import { readFrozenModel, type FrozenFiles } from '../../model/judgements/project/project-glance';
import { playedTheWholeSuite, type PlayedGlimpse } from '../../model/judgements/project/run/played-scenarios';

/**
 * Whether a clone's run files hold a run of the whole suite, judged from the files alone: the run of its model says
 * it played the whole suite, and the run file is that model's. A run narrowed inside the suite's reports rewrites the
 * run file and keeps the suite's model: a run file written after its model belongs to another run. A model that
 * cannot tell what it played is taken whole, as before it could.
 */
export function holdsAWholeRun(files: FrozenFiles): boolean {
  if (!fs.existsSync(files.run) || !fs.existsSync(files.model)) return false;
  if (fs.statSync(files.run).mtimeMs > fs.statSync(files.model).mtimeMs) return false;
  return modelPlayedPart(files) !== true;
}

// The server's pages ask it of every project several times each: a model, megabytes long, is parsed again only once it changed.
const readModels = new Map<string, { readonly version: string; readonly playedPart: boolean | undefined }>();

/**
 * Whether the run of a frozen model did not stand for the whole suite: it played part of it, or Cucumber stopped it before
 * some scenarios; unknown when the model holds no run or cannot be read.
 */
export function modelPlayedPart(files: FrozenFiles): boolean | undefined {
  let version: string;
  try {
    const stat = fs.statSync(files.model);
    version = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  } catch {
    return undefined;
  }
  const known = readModels.get(files.model);
  if (known?.version === version) return known.playedPart;
  const model = (readFrozenModel(files) ?? {}) as PlayedGlimpse;
  const playedPart = model.execution?.byScenario === undefined ? undefined : !playedTheWholeSuite(model);
  readModels.set(files.model, { version, playedPart });
  return playedPart;
}
