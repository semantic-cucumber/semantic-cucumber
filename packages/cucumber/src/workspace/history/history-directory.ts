import fs from 'node:fs';
import path from 'node:path';
import type { ProjectSnapshot } from './trends/project-snapshot';

/** The track of a snapshot taken on a detached HEAD, or outside a repository. */
export const NO_BRANCH = 'no-branch';

/**
 * The track a snapshot belongs to: a series of measures that follow each other. On the machine, its branch; in a
 * CI, the name the pipeline publishes it under — `preprod` runs the code of `main`, elsewhere.
 */
export function trackOf(snapshot: ProjectSnapshot): string {
  return snapshot.track ?? snapshot.revision.branch ?? NO_BRANCH;
}

/** Where a project's track files lie, given its id. */
export type HistoryFolder = (projectId: string) => string;

/**
 * The histories of a store: one JSON line per snapshot in a file per track, under each project's
 * folder. The machine's store and a central repository's clone are laid out alike; `folderOf` reads another layout —
 * the one 077 first wrote, which the store takes over.
 */
export class HistoryDirectory {
  private readonly folderOf: HistoryFolder;

  constructor(root: string, folderOf?: HistoryFolder) {
    this.folderOf = folderOf ?? ((projectId) => path.join(root, projectId, 'history'));
  }

  /**
   * Adds a snapshot to its project's history. A clean snapshot replaces the one of the same commit, stack and
   * source: running a commit again re-measures it, it does not add a point to its curve.
   */
  record(projectId: string, snapshot: ProjectSnapshot): void {
    const file = this.fileOf(projectId, trackOf(snapshot));
    const kept = readSnapshots(file).filter((former) => !sameMeasure(former, snapshot));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, [...kept, snapshot].map((line) => `${JSON.stringify(line)}\n`).join(''));
  }

  /** A track's snapshots, oldest first. */
  track(projectId: string, track: string): ProjectSnapshot[] {
    return readSnapshots(this.fileOf(projectId, track)).sort((left, right) => left.at.localeCompare(right.at));
  }

  /** The tracks a project has a history on, as their snapshots name them. */
  tracks(projectId: string): string[] {
    return this.files(projectId).flatMap((file) => readSnapshots(file).slice(0, 1).map(trackOf)).sort();
  }

  /** Rewrites a project's history without the snapshots `remove` picks; a file left empty goes. */
  remove(projectId: string, remove: (snapshot: ProjectSnapshot) => boolean): void {
    for (const file of this.files(projectId)) {
      const kept = readSnapshots(file).filter((snapshot) => !remove(snapshot));
      if (kept.length === 0) fs.rmSync(file);
      else fs.writeFileSync(file, kept.map((line) => `${JSON.stringify(line)}\n`).join(''));
    }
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

/** A track as a file name: `feat/x` reads `feat-x`; two tracks that collapse together still say theirs on each line. */
export function trackFileName(track: string): string {
  return track.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+/, '') || NO_BRANCH;
}

function sameMeasure(former: ProjectSnapshot, snapshot: ProjectSnapshot): boolean {
  return (
    !former.revision.dirty &&
    !snapshot.revision.dirty &&
    former.revision.commit !== null &&
    former.revision.commit === snapshot.revision.commit &&
    trackOf(former) === trackOf(snapshot) &&
    former.stack === snapshot.stack &&
    former.source.kind === snapshot.source.kind &&
    former.source.name === snapshot.source.name
  );
}

// The server's pages read every project's history several times each: a file is parsed again only once it changed.
const readFiles = new Map<string, { readonly version: string; readonly snapshots: readonly ProjectSnapshot[] }>();

/** A file's snapshots, a list of its own for each reader; a line that does not read is skipped. */
function readSnapshots(file: string): ProjectSnapshot[] {
  let version: string;
  try {
    const stat = fs.statSync(file);
    version = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  } catch {
    return [];
  }
  const known = readFiles.get(file);
  if (known?.version === version) return [...known.snapshots];
  const snapshots = parsedSnapshots(file);
  readFiles.set(file, { version, snapshots });
  return [...snapshots];
}

/** A line that does not read — cut short by a crash, written by a newer version — is skipped. */
function parsedSnapshots(file: string): ProjectSnapshot[] {
  let content: string;
  try {
    content = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  return content.split('\n').flatMap((line) => {
    if (line.trim() === '') return [];
    try {
      const snapshot = JSON.parse(line) as ProjectSnapshot;
      return snapshot.version === 1 ? [snapshot] : [];
    } catch {
      return [];
    }
  });
}
