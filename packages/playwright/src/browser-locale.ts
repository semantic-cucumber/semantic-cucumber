import type { BrowserContext, CDPSession, LaunchOptions, Page } from '@playwright/test';
import type { Adapters } from '@semantic-cucumber/system/adapters';

// Given to the browser rather than to its context: Playwright's own override of a context locale or time zone refuses
// any other, and an actor's could then not replace it.
export function localeAtLaunch(language: string | undefined, timezone: string | undefined): Pick<LaunchOptions, 'args' | 'env'> {
  if (language === undefined && timezone === undefined) return {};
  if (timezone !== undefined) refuseUnknownTimezone(timezone);
  const posix = language === undefined ? undefined : `${language.replace('-', '_')}.UTF-8`;
  return {
    args: language === undefined ? [] : [`--lang=${language}`, `--accept-lang=${language}`],
    env: {
      ...(process.env as Record<string, string>),
      ...(posix === undefined ? {} : { LANG: posix, LANGUAGE: language! }),
      ...(timezone === undefined ? {} : { TZ: timezone }),
    },
  };
}

// Chromium takes an unknown TZ for UTC without a word.
function refuseUnknownTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
  } catch (error) {
    throw new Error(`The browser was given the time zone "${timezone}", which is none. Write one like "Europe/Paris".`, { cause: error });
  }
}

/** The language and time zone one page takes: those of the actor acting, over the configured ones. */
export class PageLocale {
  private session?: CDPSession;

  constructor(
    private readonly context: BrowserContext,
    private readonly page: Page,
    private readonly configuredLanguage?: string,
  ) {}

  async apply({ language, timezone }: Adapters.Locale): Promise<void> {
    // Detaching releases every override of the session, which a second override would otherwise be refused for.
    await this.session?.detach();
    this.session = undefined;
    // A browser with a window formats in the language of the system whatever it was launched with.
    const formatted = language ?? this.configuredLanguage;
    if (formatted === undefined && timezone === undefined) return;
    this.session = await this.context.newCDPSession(this.page);
    if (timezone !== undefined) await this.session.send('Emulation.setTimezoneOverride', { timezoneId: timezone });
    if (formatted !== undefined) await this.session.send('Emulation.setLocaleOverride', { locale: formatted });
    if (language !== undefined) await this.announce(this.session, language);
  }

  private async announce(session: CDPSession, language: string): Promise<void> {
    const { userAgent, userAgentMetadata } = await this.page.evaluate(async () => {
      const hinted = (navigator as unknown as { userAgentData?: { getHighEntropyValues(hints: string[]): Promise<Record<string, unknown>> } }).userAgentData;
      const hints = ['architecture', 'bitness', 'fullVersionList', 'model', 'platformVersion'];
      return { userAgent: navigator.userAgent, userAgentMetadata: await hinted?.getHighEntropyValues(hints) };
    });
    await session.send('Emulation.setUserAgentOverride', {
      userAgent,
      acceptLanguage: language,
      ...(userAgentMetadata === undefined ? {} : { userAgentMetadata: userAgentMetadata as never }),
    });
  }
}
