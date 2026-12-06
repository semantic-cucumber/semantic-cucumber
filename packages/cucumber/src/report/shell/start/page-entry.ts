import { BRIDGE_NAME, wordsFromBridge, type PageBridge } from '../navigation/page-bridge';
import type { ScreenRegistry } from './screens';
import { takeOverScreens } from './take-over';

/** What a script of the components does in its page: take over the screens of its registry, with what the page lends, then start its navigation. */
export function takeOverPage(screens: ScreenRegistry): void {
  const bridge = (window as unknown as Readonly<Record<string, PageBridge | undefined>>)[BRIDGE_NAME];
  if (bridge === undefined) return;
  takeOverScreens(screens, document, wordsFromBridge(bridge), bridge.model);
  // Started once the screens are taken over: the first address, a link opened, reaches the screens in components too.
  if (bridge.navigationStarted) return;
  bridge.navigationStarted = true;
  bridge.navigation?.start();
}
