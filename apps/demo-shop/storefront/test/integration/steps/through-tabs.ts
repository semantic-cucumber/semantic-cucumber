import type { UIActor } from '@semantic-cucumber/cucumber';
import { Layout } from '../semantics/pages/layout.page';

// Reaching a page from inside the app: land on it, then choose its tab — the router handles the click,
// where a direct address reloads the application.
export const throughTab =
  (tab: string, actorPlaceholder: string) =>
  async (named: Readonly<Record<string, unknown>>): Promise<void> => {
    const actor = named[actorPlaceholder] as UIActor;
    await actor.navigate('/');
    await actor.choose(Layout.tabs, tab);
  };

// The same pages, from the menu under the signed-in customer's name: open it, then choose the entry.
export const throughAccountMenu =
  (entry: string, actorPlaceholder: string) =>
  async (named: Readonly<Record<string, unknown>>): Promise<void> => {
    const actor = named[actorPlaceholder] as UIActor;
    await actor.navigate('/');
    await actor.choose(Layout.accountMenu, entry);
  };
