import type { Cell } from './cells';
import type { Packs, Step } from './project';

/**
 * Playwright at the floor @semantic-cucumber/playwright takes as a peer, or the newest published: the range has
 * no upper bound, so the newest is promised too.
 */
export const FRONT_VERSIONS = {
  lowest: { '@playwright/test': '1.42.0' },
  highest: { '@playwright/test': 'latest' },
} as const;

/** What a front cell installs beside the library: the reference browser client and Playwright. */
export function frontDependencies(cell: Cell, packs: Packs): Record<string, string> {
  if (cell.front === undefined) return {};
  return { '@semantic-cucumber/playwright': `file:${packs.playwright}`, ...FRONT_VERSIONS[cell.front] };
}

/**
 * Each Playwright version drives the Chromium build it was released with, which the user downloads once, as
 * the README says: the cache is shared, so the second cell on a version finds it there.
 */
export const BROWSER_STEP: Step = {
  name: 'browser',
  bin: { package: '@playwright/test', name: 'playwright' },
  args: ['install', 'chromium'],
};
