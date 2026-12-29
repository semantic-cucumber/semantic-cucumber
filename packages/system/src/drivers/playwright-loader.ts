import { createRequire } from 'node:module';
import type { BrowserSurface, PlaywrightBrowserClientConfig } from './front';
import { isMissing, unloadable } from './interop';

export type RequireModule = (specifier: string) => unknown;

const PLAYWRIGHT_PACKAGE = '@semantic-cucumber/playwright';
const PLAYWRIGHT = '@playwright/test';

interface PlaywrightModule {
  readonly PlaywrightBrowserClient: new (config?: PlaywrightBrowserClientConfig) => BrowserSurface;
}

// Required, not imported: `front()` answers at once, and a project driving its front otherwise installs none of it.
const requireModule: RequireModule = createRequire(import.meta.url);

export function defaultBrowserClient(config: PlaywrightBrowserClientConfig | undefined, load: RequireModule = requireModule): BrowserSurface {
  const { PlaywrightBrowserClient } = playwrightModule(load);
  return new PlaywrightBrowserClient(config);
}

function playwrightModule(load: RequireModule): PlaywrightModule {
  try {
    return load(PLAYWRIGHT_PACKAGE) as PlaywrightModule;
  } catch (error) {
    if (isMissing(error, PLAYWRIGHT)) {
      throw new Error(`"${PLAYWRIGHT}" is not installed. Install it (npm install -D ${PLAYWRIGHT}), or pass your own client: front({ client }).`, { cause: error });
    }
    if (isMissing(error, PLAYWRIGHT_PACKAGE)) {
      throw new Error(
        `front() was given no client, and "${PLAYWRIGHT_PACKAGE}" is not installed. ` +
          `Install it (npm install -D ${PLAYWRIGHT_PACKAGE} ${PLAYWRIGHT}), or pass your own client: front({ client }).`,
        { cause: error },
      );
    }
    throw unloadable(PLAYWRIGHT_PACKAGE, error);
  }
}
