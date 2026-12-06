import { PlaywrightBrowserClient } from './playwright-browser-client';
import { front } from './front';

/** Grouped like the library's namespaces (`Drivers`, `Systems`, `Dom`); `BrowserClient` is a class, so it can be extended. */
export const Playwright = {
  BrowserClient: PlaywrightBrowserClient,
  front,
};
export type { PlaywrightBrowserClientConfig } from './playwright-browser-client';

export { front, FrontInfra, type BrowserSurface, type EventPushingClient } from './front';
