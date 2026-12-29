import fs from 'node:fs';
import path from 'node:path';
import { replaceFile } from '../../support/files/replaced-file';
import { NO_BRANCH, trackFileName } from './branches/track-file-name';
import { writingAlone } from './project-lock';
import type { ProjectSnapshot } from './trends/project-snapshot';
import { snapshotIn } from './trends/snapshot-format';

/** The track a snapshot belongs to: the series of the measures of its branch. */
export function trackOf(snapshot: ProjectSnapshot): string {
  return snapshot.revision.branch ?? NO_BRANCH;
}

/** A line of a track file: as it was written, and what this version reads of it. */
export interface HistoryLine {
  readonly text: string;
  readonly snapshot: ProjectSnapshot;
}

/** A line of a later version, or cut short by a crash: kept as it is, never read. */
interface UnreadLine {
  readonly text: string;
  readonly snapshot?: undefined;
}

/**
 * The histories of a store: one JSON line per snapshot in a file per track, under each project's folder. The machine's
 * store and a central repository's clone are laid out alike. A line kept is written back as it was, whatever version
 * wrote it: rewriting a file must cost the others nothing.
 */
export class HistoryDirectory {
  /** `writing` runs a write in a project's folder, alone; it throws where this version may not write. */
  constructor(
    private readonly root: string,
    private readonly writing: <Result>(folder: string, write: () => Result) => Result = writingAlone,
  ) {}

  /**
   * Adds a snapshot to its project's history. A clean snapshot replaces the one of the same commit, stack and machine:
   * running a commit again re-measures it, it does not add a point to its curve. Answers false when a more recent
   * measure stands there already.
   */
  record(projectId: string, snapshot: ProjectSnapshot): boolean {
    return this.bring(projectId, [{ text: JSON.stringify(snapshot), snapshot }]) === 1;
  }

  /** Records lines as they were written in another store; answers how many came in. */
  bring(projectId: string, brought: readonly HistoryLine[]): number {
    return this.writing(this.projectFolder(projectId), () => {
      const files = new TrackFiles(this.files(projectId));
      const added = brought.filter((line) => files.add(line, this.fileOf(projectId, trackOf(line.snapshot))));
      files.save();
      return added.length;
    });
  }

  /** A track's snapshots, oldest first. */
  track(projectId: string, track: string): ProjectSnapshot[] {
    return this.lines(projectId, track).map(({ snapshot }) => snapshot);
  }

  /** A track's snapshots with the lines that hold them, oldest first. */
  lines(projectId: string, track: string): HistoryLine[] {
    return this.readLines(projectId)
      .filter(({ snapshot }) => trackOf(snapshot) === track)
      .sort((left, right) => left.snapshot.at.localeCompare(right.snapshot.at));
  }

  /** All that the history of a project holds, to tell whether it changed since. */
  contentOf(projectId: string): string {
    return this.files(projectId).sort().map((file) => fs.readFileSync(file, 'utf8')).join('');
  }

  /** Whether a later version wrote lines this one cannot read. */
  holdsUnreadLines(projectId: string): boolean {
    return this.files(projectId).flatMap(readLines).some((line) => !isRead(line));
  }

  /** The tracks a project has a history on. The lines say them: a file of a former version may hold two. */
  tracks(projectId: string): string[] {
    return [...new Set(this.readLines(projectId).map(({ snapshot }) => trackOf(snapshot)))].sort();
  }

  /** Takes out of a project's history the snapshots `remove` picks; a file left empty goes. */
  remove(projectId: string, remove: (snapshot: ProjectSnapshot) => boolean): void {
    if (this.files(projectId).length === 0) return;
    this.writing(this.projectFolder(projectId), () => {
      for (const file of this.files(projectId)) {
        const lines = readLines(file);
        const kept = lines.filter((line) => line.snapshot === undefined || !remove(line.snapshot));
        if (kept.length === 0) fs.rmSync(file);
        else if (kept.length < lines.length) writeLines(file, kept);
      }
    });
  }

  private readLines(projectId: string): HistoryLine[] {
    return this.files(projectId).flatMap((file) => readLines(file).filter(isRead));
  }

  private projectFolder(projectId: string): string {
    return path.join(this.root, projectId);
  }

  private folderOf(projectId: string): string {
    return path.join(this.projectFolder(projectId), 'history');
  }

  private fileOf(projectId: string, track: string): string {
    return path.join(this.folderOf(projectId), `${trackFileName(track)}.jsonl`);
  }

  private files(projectId: string): string[] {
    const folder = this.folderOf(projectId);
    if (!fs.existsSync(folder)) return [];
    return fs.readdirSync(folder).filter((name) => name.endsWith('.jsonl')).map((name) => path.join(folder, name));
  }
}

/** The files of a project's history while lines are added: a measure taken again leaves the file that held it. */
class TrackFiles {
  private readonly lines: Map<string, (HistoryLine | UnreadLine)[]>;
  private readonly changed = new Set<string>();

  constructor(files: readonly string[]) {
    this.lines = new Map(files.map((file) => [file, readLines(file)]));
  }

  /** False when a more recent measure stands there already. */
  add(line: HistoryLine, file: string): boolean {
    const isSame = ({ snapshot }: HistoryLine | UnreadLine): boolean => snapshot !== undefined && sameMeasure(snapshot, line.snapshot);
    const holding = [...this.lines].filter(([, lines]) => lines.some(isSame));
    if (holding.some(([, lines]) => lines.some((former) => isSame(former) && isLater(former.snapshot!, line.snapshot)))) return false;
    for (const [held, lines] of holding) this.change(held, lines.filter((former) => !isSame(former)));
    this.change(file, [...(this.lines.get(file) ?? []), line]);
    return true;
  }

  // The files that gained a line first: interrupted, the save leaves a measure twice rather than nowhere.
  save(): void {
    const [emptied, kept] = [[...this.changed].filter((file) => this.lines.get(file)!.length === 0), [...this.changed].filter((file) => this.lines.get(file)!.length > 0)];
    for (const file of kept.reverse()) writeLines(file, this.lines.get(file)!);
    for (const file of emptied) fs.rmSync(file, { force: true });
  }

  private change(file: string, lines: (HistoryLine | UnreadLine)[]): void {
    this.lines.set(file, lines);
    this.changed.delete(file);
    this.changed.add(file);
  }
}

function sameMeasure(former: ProjectSnapshot, snapshot: ProjectSnapshot): boolean {
  return (
    !former.revision.dirty &&
    !snapshot.revision.dirty &&
    former.revision.commit !== null &&
    former.revision.commit === snapshot.revision.commit &&
    trackOf(former) === trackOf(snapshot) &&
    former.played.stack === snapshot.played.stack &&
    former.measuredBy.kind === snapshot.measuredBy.kind &&
    former.measuredBy.id === snapshot.measuredBy.id
  );
}

function isLater(one: ProjectSnapshot, other: ProjectSnapshot): boolean {
  return new Date(one.at).getTime() > new Date(other.at).getTime();
}

function isRead(line: HistoryLine | UnreadLine): line is HistoryLine {
  return line.snapshot !== undefined;
}

function writeLines(file: string, lines: readonly (HistoryLine | UnreadLine)[]): void {
  replaceFile(file, lines.map(({ text }) => `${text}\n`).join(''));
}

// The server's pages read every project's history several times each: a file is parsed again only once it changed.
const readFiles = new Map<string, { readonly version: string; readonly lines: readonly (HistoryLine | UnreadLine)[] }>();

/** A file's lines, a list of its own for each reader. */
function readLines(file: string): (HistoryLine | UnreadLine)[] {
  let version: string;
  try {
    const stat = fs.statSync(file);
    version = `${stat.ino}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  } catch {
    return [];
  }
  const known = readFiles.get(file);
  if (known?.version === version) return [...known.lines];
  const lines = fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((text) => text.trim() !== '')
    .map(readLine);
  readFiles.set(file, { version, lines });
  return [...lines];
}

function readLine(text: string): HistoryLine | UnreadLine {
  try {
    const snapshot = snapshotIn(JSON.parse(text));
    return snapshot === undefined ? { text } : { text, snapshot };
  } catch {
    return { text };
  }
}
