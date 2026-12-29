import fs from 'node:fs';
import path from 'node:path';
import { readPagesChoice, type PagesChoice } from '../hub-descriptor';
import { holdsPagesPipeline, SITE_FOLDER } from '../ci/pages-pipeline';
import type { PagesOutcome } from './pages-outcome';

export interface PagesAsked {
  /** What the person publishing answers; none, the repository's own choice holds. */
  readonly pages?: boolean;
  /** A CI job: nobody reads what the pages show, so it settles nothing for the team. */
  readonly unattended?: boolean;
}

export interface PagesDecision {
  readonly outcome: PagesOutcome;
  /** To write in the repository, for the machines that publish after this one. */
  readonly choice?: PagesChoice;
}

/**
 * Whether the repository publishes the report's pages. Without a choice, a version from before it was asked put them
 * online: the team reads them. `undecided` is written by the versions that ask, so that pages an older machine writes
 * there afterwards are never taken for an agreement.
 */
export function repositoryPublishesPages(clone: string, url: string): boolean {
  const choice = readPagesChoice(clone);
  return choice === undefined ? holdsPages(clone) && holdsPagesPipeline(clone, url) : choice === true;
}

export function pagesDecisionOf(clone: string, url: string, { pages, unattended = false }: PagesAsked): PagesDecision {
  const chosen = readPagesChoice(clone);
  if (pages !== undefined) return { outcome: outcomeOf(pages, chosen !== pages), choice: pages };
  if (typeof chosen === 'boolean') return { outcome: outcomeOf(chosen, false) };
  if (!repositoryPublishesPages(clone, url)) return { outcome: 'undecided', choice: 'undecided' };
  return unattended ? { outcome: 'published' } : { outcome: 'first-published', choice: true };
}

function outcomeOf(published: boolean, first: boolean): PagesOutcome {
  if (published) return first ? 'first-published' : 'published';
  return first ? 'first-declined' : 'declined';
}

export function holdsPages(clone: string): boolean {
  return fs.existsSync(path.join(clone, SITE_FOLDER));
}
