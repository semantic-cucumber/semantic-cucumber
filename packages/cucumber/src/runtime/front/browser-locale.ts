import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { Actor } from '../actors/actor';
import { localeOf } from '../../vocabulary/locale/actor-locale';
import { optionalBrowserDriver } from '@semantic-cucumber/system/internal';

interface LocalePort {
  useLocale(locale: Adapters.Locale): Promise<void>;
}

/** One shared browser, in one language and time zone at a time: those of the actor about to act. */
export class BrowserLocales {
  // Unknown after a failure: the page may have been left with neither the former one nor the new one.
  private applied: Adapters.Locale | undefined = {};

  constructor(private readonly port: () => LocalePort | undefined) {}

  async follow(actor: Actor): Promise<void> {
    const asked = localeOf(actor);
    if (this.applied !== undefined && asked.language === this.applied.language && asked.timezone === this.applied.timezone) return;
    this.applied = undefined;
    await this.port()?.useLocale(asked);
    this.applied = asked;
  }

  /** The browser's reset gives it back the configured ones. */
  forget(): void {
    this.applied = {};
  }
}

export const browserLocales = new BrowserLocales(optionalBrowserDriver);
