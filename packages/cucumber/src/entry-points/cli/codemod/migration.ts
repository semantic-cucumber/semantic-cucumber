import fs from 'node:fs';
import path from 'node:path';
import {
  CUCUMBER_MODULE,
  SEMANTIC_CUCUMBER_MODULE,
  rewriteModuleSpecifier,
} from '../../../support/module-specifier';
import * as manifest from './package-manifest';
import { findSourceFiles } from './source-files';

export type Direction = 'attach' | 'detach';

export interface FileChange {
  readonly file: string;
  readonly occurrences: number;
}

export interface MigrationPlan {
  readonly direction: Direction;
  readonly files: readonly FileChange[];
  readonly manifestChanged: boolean;
}

export interface MigrationOptions {
  readonly root: string;
  /** Of the dependency `attach` adds. */
  readonly version?: string;
}

/** Writes nothing: planning apart from writing is what makes `--dry-run` free and the plan testable. */
export function planMigration(direction: Direction, options: MigrationOptions): MigrationPlan {
  return migrate(direction, options, false);
}

/**
 * Idempotent: a second run finds no occurrence left. `detach` is only the inverse of `attach`; what has no
 * Cucumber form is refused beforehand by the preflight.
 */
export function applyMigration(direction: Direction, options: MigrationOptions): MigrationPlan {
  return migrate(direction, options, true);
}

function migrate(direction: Direction, options: MigrationOptions, write: boolean): MigrationPlan {
  const { from, to } = modulesFor(direction);
  // Read before a source is written: a manifest refused leaves the project as it was.
  const manifestChange = planManifest(direction, options);

  const files = findSourceFiles(options.root).flatMap((file) => {
    const { content, occurrences } = rewriteModuleSpecifier(fs.readFileSync(file, 'utf8'), from, to);
    if (occurrences === 0) return [];
    if (write) fs.writeFileSync(file, content);
    return [{ file: path.relative(options.root, file), occurrences }];
  });

  if (write && manifestChange.changed) fs.writeFileSync(manifestPath(options.root), manifestChange.content);

  return { direction, files, manifestChanged: manifestChange.changed };
}

function modulesFor(direction: Direction): { from: string; to: string } {
  return direction === 'attach'
    ? { from: CUCUMBER_MODULE, to: SEMANTIC_CUCUMBER_MODULE }
    : { from: SEMANTIC_CUCUMBER_MODULE, to: CUCUMBER_MODULE };
}

function planManifest(direction: Direction, options: MigrationOptions): manifest.ManifestChange {
  const file = manifestPath(options.root);
  if (!fs.existsSync(file)) return { content: '', changed: false };

  const content = fs.readFileSync(file, 'utf8');

  return direction === 'attach'
    ? manifest.addAlongside(
        content,
        CUCUMBER_MODULE,
        SEMANTIC_CUCUMBER_MODULE,
        options.version ?? '*',
      )
    : manifest.remove(content, SEMANTIC_CUCUMBER_MODULE);
}

function manifestPath(root: string): string {
  return path.join(root, 'package.json');
}
