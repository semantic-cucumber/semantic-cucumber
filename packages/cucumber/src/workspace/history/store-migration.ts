import fs from 'node:fs';
import path from 'node:path';
import { HistoryDirectory } from './history-directory';
import { storeIdOf, type ProjectStore } from './project-store';

/** 077 named a project's history folder by its name and a hash of its path: `orders-3f9a1c`. */
const HASHED = /^(.+)-[0-9a-f]{6}$/;

/**
 * Moves the histories 077 wrote (`history/<name>-<hash>/<track>.jsonl`) into the store, once: each
 * snapshot recorded anew, so that two clones of one project merge without doubling a measure; the old folder goes
 * once all of it is in. A folder that fails to move stays, to be moved the next time.
 */
export function migrateHistories(legacyRoot: string, store: ProjectStore): void {
  if (!fs.existsSync(legacyRoot)) return;
  const legacy = new HistoryDirectory(legacyRoot, (projectId) => path.join(legacyRoot, projectId));
  for (const folder of fs.readdirSync(legacyRoot)) {
    if (!fs.statSync(path.join(legacyRoot, folder)).isDirectory()) continue;
    try {
      const id = storeIdOf(HASHED.exec(folder)?.[1] ?? folder);
      for (const track of legacy.tracks(folder)) for (const snapshot of legacy.track(folder, track)) store.history.record(id, snapshot);
      fs.rmSync(path.join(legacyRoot, folder), { recursive: true, force: true });
    } catch {
      // Left where it was: the next start tries again.
    }
  }
  if (fs.readdirSync(legacyRoot).length === 0) fs.rmSync(legacyRoot, { recursive: true, force: true });
}
