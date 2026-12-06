import { OFFICIAL, PACKAGE_HOMEPAGE, PACKAGE_REPOSITORY, type OfficialLink } from './official-links';

/** A published text and the official links it must carry. */
export interface LinkedText {
  readonly file: string;
  readonly text: string;
  readonly requires: readonly OfficialLink[];
}

/** A manifest of a published package, as far as its links go. */
export interface LinkedManifest {
  readonly file: string;
  readonly homepage?: string;
  readonly repository?: string | { readonly url?: string };
  readonly publishConfig?: { readonly registry?: string; readonly access?: string };
}

const OWN_HOSTS = /https?:\/\/(?:[a-z0-9-]+\.)*(?:semantic-cucumber\.dev|npmjs\.com\/package\/@semantic-cucumber|github\.com\/semantic-cucumber|marketplace\.visualstudio\.com\/items\?itemName=semantic-cucumber|npm\.pkg\.github\.com)[^\s)"'<>`\]]*/g;

const KNOWN_PREFIXES: readonly string[] = [
  OFFICIAL.site,
  OFFICIAL.npm,
  OFFICIAL.repository,
  OFFICIAL.marketplace,
  OFFICIAL.extensionRepository,
  'https://github.com/semantic-cucumber/semantic-cucumber-',
];

/** The faults of a text: an official link missing, or one of our own addresses that is not an official one. */
export function textFaults({ file, text, requires }: LinkedText): string[] {
  const missing = requires.filter((link) => !text.includes(OFFICIAL[link])).map((link) => `${file}: no link to ${link} (${OFFICIAL[link]})`);
  const stray = [...new Set(text.match(OWN_HOSTS) ?? [])].filter((url) => !isOfficial(url)).map((url) => `${file}: ${url} is none of the official addresses`);
  return [...missing, ...stray];
}

/** The faults of a published manifest: its homepage, its repository, and a registry other than npm's. */
export function manifestFaults(manifest: LinkedManifest): string[] {
  const repository = typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url;
  return [
    ...(manifest.homepage === PACKAGE_HOMEPAGE ? [] : [`${manifest.file}: homepage is ${manifest.homepage ?? 'missing'}, expected ${PACKAGE_HOMEPAGE}`]),
    ...(repository === PACKAGE_REPOSITORY ? [] : [`${manifest.file}: repository is ${repository ?? 'missing'}, expected ${PACKAGE_REPOSITORY}`]),
    ...(manifest.publishConfig?.registry === undefined ? [] : [`${manifest.file}: publishConfig.registry sends it to ${manifest.publishConfig.registry}, not to npm`]),
    ...(manifest.publishConfig?.access === 'public' ? [] : [`${manifest.file}: publishConfig.access must be public, a scoped package is private by default`]),
  ];
}

function isOfficial(url: string): boolean {
  const bare = url.replace(/[.,;:]+$/, '');
  return KNOWN_PREFIXES.some((prefix) => bare === prefix || bare.startsWith(prefix.endsWith('-') ? prefix : `${prefix}/`) || bare.startsWith(`${prefix}#`));
}
