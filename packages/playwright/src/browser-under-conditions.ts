import type { BrowserContext, Page } from '@playwright/test';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { PageLocale } from './browser-locale';

/**
 * The conditions a scenario plays the browser under, set by its `Given.BrowserIs` and given back by `reset`. A page cannot load offline,
 * mocks included: the network is cut once each navigation has loaded its page.
 */
export class BrowserUnderConditions {
  readonly locale: PageLocale;
  private offline = false;
  private clockFixed = false;
  private readonly defaultScreen: { readonly width: number; readonly height: number } | null;

  constructor(
    private readonly context: BrowserContext,
    private readonly page: Page,
    private readonly origin: string,
    language?: string,
  ) {
    this.defaultScreen = page.viewportSize();
    this.locale = new PageLocale(context, page, language);
  }

  async apply(conditions: Adapters.BrowserConditions): Promise<void> {
    if (conditions.clock !== undefined) {
      await this.page.clock.setFixedTime(new Date(conditions.clock));
      this.clockFixed = true;
    }
    if (conditions.screen !== undefined) await this.page.setViewportSize(conditions.screen);
    if (conditions.permissions !== undefined) await this.context.grantPermissions([...conditions.permissions], { origin: this.origin });
    if (conditions.online !== undefined) await this.cutNetwork(!conditions.online);
  }

  async navigating(goto: () => Promise<void>): Promise<void> {
    if (!this.offline) return goto();
    await this.context.setOffline(false);
    try {
      await goto();
    } finally {
      await this.context.setOffline(true);
    }
  }

  async restore(): Promise<void> {
    await this.cutNetwork(false);
    await this.locale.apply({});
    await this.context.clearPermissions();
    if (this.defaultScreen !== null) await this.page.setViewportSize(this.defaultScreen);
    if (this.clockFixed) {
      // Playwright cannot uninstall its clock: time is set back to now and let flow, as it does unfaked.
      await this.page.clock.setSystemTime(new Date());
      await this.page.clock.resume();
      this.clockFixed = false;
    }
  }

  private async cutNetwork(offline: boolean): Promise<void> {
    this.offline = offline;
    await this.context.setOffline(offline);
  }
}
