import { mapCssUrls } from '@semantic-cucumber/replay/internal';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { withoutSecrets } from '@semantic-cucumber/system/internal';
import type { WithoutMachineFolders } from '../../support/text/machine-folders';

/**
 * The assets under the addresses the published captures give them: found under the address as it was served, an image
 * whose address held a secret would be stored, then said missing.
 */
export function publishedAssets(assets: Adapters.ReplayAssets, withoutFolders: WithoutMachineFolders): Adapters.ReplayAssets {
  const publishedAddress = (url: string): string => addressReadBack(withoutFolders(withoutSecrets(url)));
  const hashesByUrl = new Map<string, Set<string>>();
  for (const [url, hash] of Object.entries(assets.byUrl)) {
    const published = publishedAddress(url);
    hashesByUrl.set(published, (hashesByUrl.get(published) ?? new Set()).add(hash));
  }
  const found = [...hashesByUrl].flatMap(([url, hashes]) => (hashes.size === 1 ? [[url, [...hashes][0]!] as const] : []));
  // Two images the secret alone told apart: none is shown rather than one for the other.
  const ambiguous = [...hashesByUrl].flatMap(([url, hashes]) => (hashes.size === 1 ? [] : [url]));
  const missing = [...new Set([...assets.missing.map(publishedAddress), ...ambiguous])].filter((url) => hashesByUrl.get(url)?.size !== 1).sort();
  const contents = Object.fromEntries(Object.entries(assets.contents).map(([hash, content]) => [hash, publishedContent(content, addressOf(hash, assets), (css, sheetUrl) => withoutFolders(mapCssUrls(css, sheetUrl, publishedAddress)))]));
  return { byUrl: Object.fromEntries(found), contents, missing };
}

type AssetContent = Adapters.ReplayAssets['contents'][string];

// A stylesheet names its images by their address too, and the replay looks them up under the published one.
function publishedContent(content: AssetContent, servedFrom: string | undefined, publishedSheet: (css: string, sheetUrl: string | undefined) => string): AssetContent {
  if (!content.contentType.includes('text/css')) return content;
  const written = Buffer.from(content.base64, 'base64').toString('utf8');
  const published = publishedSheet(written, servedFrom);
  return published === written ? content : { ...content, base64: Buffer.from(published, 'utf8').toString('base64') };
}

function addressOf(hash: string, { byUrl }: Adapters.ReplayAssets): string | undefined {
  return Object.keys(byUrl).find((url) => byUrl[url] === hash);
}

/** An address as the replay resolves it from a capture, its special characters encoded. */
function addressReadBack(url: string): string {
  return URL.canParse(url) ? new URL(url).href : url;
}
