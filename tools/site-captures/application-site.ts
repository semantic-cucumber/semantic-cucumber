import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { CATALOGS, createTranslator } from '../../packages/cucumber/src/i18n';

import { trackFileName } from '../../packages/cucumber/src/workspace/history/history-directory';
import { SITE_FOLDER } from '../../packages/cucumber/src/workspace/sharing/ci/pages-pipeline';
import { LIBRARY_VERSION } from '../../packages/cucumber/src/support/library-version';
import { writeHubSite } from '../../packages/cucumber/src/entry-points/server/static-site';

/**
 * Copies, from a store laid out like the machine's, the projects of one application, each with its runs of one
 * track only: the site shows what this branch plays, not a run another branch left behind.
 */
export function gatherApplication(store: string, application: string, track: string, into: string): string[] {
  const projects = join(store, 'projects');
  const kept = readdirSync(projects).filter((id) => applicationOf(join(projects, id)) === application && hasRunOn(join(projects, id), track));
  for (const id of kept) {
    const from = join(projects, id);
    const to = join(into, 'projects', id);
    cpSync(join(from, 'project.json'), join(to, 'project.json'));
    cpSync(join(from, 'latest', trackFileName(track)), join(to, 'latest', trackFileName(track)), { recursive: true });
    const history = join(from, 'history', `${trackFileName(track)}.jsonl`);
    if (existsSync(history)) cpSync(history, join(to, 'history', `${trackFileName(track)}.jsonl`));
  }
  return kept;
}

/**
 * The application's pages as Pages would publish them, once per language, in `out/<language>`: a page beside the rail
 * reads in the language it was written in, so a reader in French must find the whole site written in French.
 */
export function writeApplicationSites(store: string, application: string, track: string, out: string): string[] {
  const clone = mkdtempSync(join(tmpdir(), 'application-site-'));
  try {
    const projects = gatherApplication(store, application, track, clone);
    rmSync(out, { recursive: true, force: true });
    for (const locale of Object.keys(CATALOGS) as (keyof typeof CATALOGS)[]) {
      writeHubSite(clone, { kind: 'application', name: application }, { version: LIBRARY_VERSION, translate: createTranslator(CATALOGS[locale] as never, locale), locale });
      cpSync(join(clone, SITE_FOLDER), join(out, locale), { recursive: true });
      rmSync(join(clone, SITE_FOLDER), { recursive: true, force: true });
    }
    return projects;
  } finally {
    rmSync(clone, { recursive: true, force: true });
  }
}

function applicationOf(projectFolder: string): string | undefined {
  try {
    return (JSON.parse(readFileSync(join(projectFolder, 'project.json'), 'utf8')) as { application?: string }).application;
  } catch {
    return undefined;
  }
}

function hasRunOn(projectFolder: string, track: string): boolean {
  return existsSync(join(projectFolder, 'latest', trackFileName(track)));
}
