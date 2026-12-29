import type { ProjectStore } from '../../history/project-store';
import { HubLog } from '../hub-log';
import { HubMemory } from '../hub-memory';
import type { Published } from './hub-publication';
import { publishesPages } from './pages-outcome';

/** What this machine learns of a repository by publishing to it, from a command as from a page. */
export function rememberPublication(store: ProjectStore, url: string, { commit, pages }: Published, build: string, now: Date): void {
  const published = publishesPages(pages.outcome);
  HubLog.publications(store.root).record(url, now);
  new HubMemory(store.root).remember(url, { ...(commit === undefined ? {} : { head: commit }), pages: published, ...(published ? { build } : {}) });
}
