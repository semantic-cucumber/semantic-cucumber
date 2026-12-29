import fs from 'node:fs';
import path from 'node:path';
import { jsonIn } from '../../../support/files/kept-json';
import { replaceByCopy, replaceFile } from '../../../support/files/replaced-file';
import { frozenRunDate } from '../../../model/judgements/project/project-glance';
import type { HistoryDirectory } from '../history-directory';
import { formerTrackFileName, trackFileName } from './track-file-name';

/** The last run of a track: the model it froze, which holds what it played, and when it ended. */
export interface KeptRun {
  readonly model: string;
  readonly at: Date;
}

/** Kept beside a model: when its run was, told without reading a file megabytes long, and its branch, which the name of its folder is not. */
export interface RunOrigin {
  readonly at: string;
  readonly track: string;
}

/** The stack of a run that named none; a run kept before the stacks were told apart stands for every stack. */
const ANY_STACK = '';
const STACKS = 'stacks';
const MODEL = 'model.json';
/** What a store kept of a run up to version 0.1: its run file, which the model holds too. */
const FORMER_RUN = 'run.json';
const ORIGIN = 'at.json';

/** A folder of a kept run: that of its track, and that of its stack in it. */
interface RunFolder {
  readonly track: string;
  readonly path: string;
}

interface RunPoint {
  readonly track: string;
  readonly at: number;
  readonly stack: string;
}

/**
 * The last run each branch of a project keeps on each stack, in a folder named after the branch. The branch written
 * beside the run is the one it belongs to: a store of format 1 named one folder for two branches, and wrote none.
 */
export class KeptRuns {
  private readonly folder: string;
  private pointsByFormerName: Map<string, RunPoint[]> | undefined;

  constructor(
    projectFolder: string,
    private readonly projectId: string,
    private readonly history: HistoryDirectory,
  ) {
    this.folder = path.join(projectFolder, 'latest');
  }

  /** In place of the former one, which another name may hold. */
  keep(track: string, { model, at }: KeptRun, stack: string = ANY_STACK): void {
    const former = this.folderOf(track, stack);
    const folder = stackFolderOf(path.join(this.folder, trackFileName(track)), stack);
    const origin = `${JSON.stringify({ at: at.toISOString(), track } satisfies RunOrigin)}\n`;
    // Interrupted, a run must not leave its model without its branch, which the folder or the history would then guess.
    if (originIn(folder).track === undefined) replaceFile(path.join(folder, ORIGIN), origin);
    replaceByCopy(model, path.join(folder, MODEL));
    replaceFile(path.join(folder, ORIGIN), origin);
    fs.rmSync(path.join(folder, FORMER_RUN), { force: true });
    if (former !== undefined && former !== folder) for (const file of [MODEL, FORMER_RUN, ORIGIN]) fs.rmSync(path.join(former, file), { force: true });
  }

  /** One kept before the stacks were told apart stands for every stack. */
  latest(track: string, stack: string = ANY_STACK): KeptRun | undefined {
    const folder = this.folderOf(track, stack) ?? this.folderOf(track, ANY_STACK);
    return folder === undefined ? undefined : keptIn(folder);
  }

  /** The run kept of a branch on this very stack. */
  keptOn(track: string, stack: string): KeptRun | undefined {
    const folder = this.folderOf(track, stack);
    return folder === undefined ? undefined : keptIn(folder);
  }

  drop(track: string, stack: string): void {
    const folder = this.folderOf(track, stack);
    if (folder !== undefined) for (const file of [MODEL, FORMER_RUN, ORIGIN]) fs.rmSync(path.join(folder, file), { force: true });
  }

  /** The stacks a track keeps a run of, apart from the one that named none. */
  stacks(track: string): string[] {
    const named = foldersNamedAfter(track).flatMap((name) => stacksIn(path.join(this.folder, name)));
    return [...new Set(named)].filter((stack) => this.folderOf(track, stack) !== undefined).sort();
  }

  tracks(): string[] {
    return [...new Set(this.trackFolders().flatMap((folder) => [ANY_STACK, ...stacksIn(folder.path)].flatMap((stack) => this.ownerOf(folder, stack) ?? [])))].sort();
  }

  /** The most recent run kept, whatever its branch, on a stack or on any. */
  mostRecent(stack?: string): KeptRun | undefined {
    const kept = this.trackFolders().flatMap((folder) => {
      const stacks = stack === undefined ? [ANY_STACK, ...stacksIn(folder.path)] : [stack];
      return stacks.flatMap((name) => keptIn(stackFolderOf(folder.path, name)) ?? (stack === undefined ? undefined : keptIn(folder.path)) ?? []);
    });
    return kept.sort((left, right) => right.at.getTime() - left.at.getTime())[0];
  }

  private folderOf(track: string, stack: string): string | undefined {
    const folder = foldersNamedAfter(track)
      .map((name) => ({ track: name, path: path.join(this.folder, name) }))
      .find((candidate) => this.ownerOf(candidate, stack) === track);
    return folder === undefined ? undefined : stackFolderOf(folder.path, stack);
  }

  private trackFolders(): RunFolder[] {
    return fs.existsSync(this.folder) ? fs.readdirSync(this.folder).map((name) => ({ track: name, path: path.join(this.folder, name) })) : [];
  }

  /** The track a kept run belongs to; none where no run is kept. */
  private ownerOf(folder: RunFolder, stack: string): string | undefined {
    const stackFolder = stackFolderOf(folder.path, stack);
    const kept = keptIn(stackFolder);
    if (kept === undefined) return undefined;
    return originIn(stackFolder).track ?? this.ranThen(folder.track, stack, kept.at) ?? folder.track;
  }

  /**
   * Of the branches a store of format 1 kept in one folder, the one whose run is that kept there: the point of a run is
   * recorded as its model is kept. Never the last to run, which a merge or a later run of the other would change.
   */
  private ranThen(name: string, stack: string, at: Date): string | undefined {
    const distance = (point: RunPoint): number => Math.abs(point.at - at.getTime());
    const points = (this.pointsByFormerName ??= this.runPointsByFormerName()).get(name) ?? [];
    const onTheStack = points.filter((point) => point.stack === stack);
    return (onTheStack.length > 0 ? onTheStack : points).reduce<RunPoint | undefined>((nearest, point) => (nearest === undefined || distance(point) < distance(nearest) ? point : nearest), undefined)?.track;
  }

  private runPointsByFormerName(): Map<string, RunPoint[]> {
    const points = this.history.tracks(this.projectId).flatMap((track) =>
      this.history
        .track(this.projectId, track)
        .filter(({ origin }) => origin === 'run')
        .map((point) => ({ track, at: Date.parse(point.at), stack: point.played.stack })),
    );
    const byName = new Map<string, RunPoint[]>();
    for (const point of points) {
      const name = formerTrackFileName(point.track);
      byName.set(name, [...(byName.get(name) ?? []), point]);
    }
    return byName;
  }
}

function foldersNamedAfter(track: string): string[] {
  return [...new Set([trackFileName(track), formerTrackFileName(track)])];
}

function stackFolderOf(trackFolder: string, stack: string): string {
  return stack === ANY_STACK ? trackFolder : path.join(trackFolder, STACKS, encodeURIComponent(stack));
}

function stacksIn(trackFolder: string): string[] {
  const folder = path.join(trackFolder, STACKS);
  return fs.existsSync(folder) ? fs.readdirSync(folder).map(decodeURIComponent) : [];
}

function keptIn(folder: string): KeptRun | undefined {
  const model = path.join(folder, MODEL);
  if (!fs.existsSync(model)) return undefined;
  const at = originIn(folder).at ?? frozenRunDate({ model });
  return at === undefined ? undefined : { model, at };
}

function originIn(folder: string): { readonly at?: Date; readonly track?: string } {
  const { at, track } = (jsonIn(path.join(folder, ORIGIN)) ?? {}) as Partial<Record<keyof RunOrigin, unknown>>;
  const date = new Date(String(at));
  return { ...(Number.isNaN(date.getTime()) ? {} : { at: date }), ...(typeof track === 'string' ? { track } : {}) };
}
