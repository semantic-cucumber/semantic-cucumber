import type { Git } from './git-runner';
import { storeIsNewer } from '../history/store-format';
import { withFreshClone } from './hub-clone';
import { readHubDescriptor, type HubDescriptor } from './hub-descriptor';
import { refusalOf, type HubAccessRefusal, type HubRefusal } from './hub-refused';
import { repositoryPublishesPages } from './publication/repository-pages';
import { isHubUrl } from './hub-url';

/** Why an occupied repository is refused, with what it holds when that is someone's results. */
export function occupiedBy(found: HubDescriptor | 'unreadable'): readonly [HubRefusal, string] {
  return found === 'unreadable' ? ['holds-files', ''] : ['holds-another', `${found.kind} ${found.name}`];
}

/** What the server found at a URL, without writing anything there. */
export type HubAccess =
  | { readonly reachable: true; readonly holds?: HubDescriptor | 'unreadable'; readonly publishesPages?: boolean }
  | { readonly reachable: false; readonly refusal: HubAccessRefusal; readonly said: string };

/**
 * Whether the machine reaches the repository, with the user's own keys, and what it already holds: an
 * empty repository, or the `hub.json` of what it carries. Only reads: `ls-remote`, then a shallow clone thrown away.
 */
export function inspectHub(url: string, git: Git): HubAccess {
  if (!isHubUrl(url.trim())) return { reachable: false, refusal: 'not-a-url', said: '' };
  const listed = git(['ls-remote', '--heads', '--', url]);
  if (!listed.ok) return { reachable: false, refusal: refusalOf(listed.stderr), said: lastLine(listed.stderr) };
  if (listed.stdout.trim() === '') return { reachable: true };
  const cloned = withFreshClone(url, git, 'last-commit', (clone) => ({ newer: storeIsNewer(clone), holds: readHubDescriptor(clone), publishesPages: repositoryPublishesPages(clone, url) }));
  if ('refusal' in cloned) return { reachable: false, refusal: cloned.refusal, said: lastLine(cloned.said) };
  const { newer, holds, publishesPages } = cloned.result;
  if (newer) return { reachable: false, refusal: 'newer-format', said: '' };
  return holds === undefined ? { reachable: true } : { reachable: true, holds, publishesPages };
}

function lastLine(text: string): string {
  return text.trim().split('\n').filter((line) => line.trim() !== '').at(-1) ?? '';
}
