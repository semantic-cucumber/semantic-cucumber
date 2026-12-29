import { afterEach, describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { Actor } from '../../../src/runtime/actors/actor';
import { localeOf } from '../../../src/vocabulary/locale/actor-locale';
import { ActorTypeRegistry } from '../../../src/runtime/actors/actor-registry';
import { BrowserLocales } from '../../../src/runtime/front/browser-locale';
import { forgetHttp, httpClientFor, useHttp, type HttpConfig, type HttpRequest } from '../../../src/runtime/systems/http-client';
import { resolveTransports } from '../../../src/runtime/systems/transports';

class Customer extends Actor {}

const alice = (): Actor => new Customer('Alice', 'customer');

async function headersSent(
  actor: Actor,
  config: Omit<HttpConfig, 'send'> = {},
  headers?: Record<string, string>,
  credentials: Record<string, string> = { Authorization: 'Bearer t' },
) {
  const sent: HttpRequest[] = [];
  useHttp({
    ...config,
    send: async (request) => {
      sent.push(request);
      return { status: 200, headers: {}, body: undefined };
    },
  });
  const presented = { credentials: { headers: credentials } } as never;
  await httpClientFor({ method: 'GET', path: '/orders' }, async () => presented, () => localeOf(actor)).call(headers ? { headers } : {});
  return sent[0]!.headers;
}

afterEach(() => forgetHttp());

describe('the language and time zone of an actor', () => {
  it('keeps what an earlier call gave when a later one gives the other', () => {
    const actor = alice();
    actor.useLocale({ language: 'fr-FR' });
    actor.useLocale({ timezone: 'Asia/Tokyo' });

    expect(localeOf(actor)).toEqual({ language: 'fr-FR', timezone: 'Asia/Tokyo' });
  });

  it('refuses a name it does not know, a language or a time zone that is none', () => {
    expect(() => alice().useLocale({ timeZone: 'Asia/Tokyo' } as never)).toThrow(/useLocale.*"timeZone".*language, timezone/);
    expect(() => alice().useLocale({ language: 'fr_FR' })).toThrow(/useLocale.*"fr_FR"/);
    expect(() => alice().useLocale({ timezone: 'Paris' })).toThrow(/useLocale.*"Paris"/);
  });

  it('is sent with every HTTP call of the actor, beside what authenticates it', async () => {
    const actor = alice();
    actor.useLocale({ language: 'fr-FR', timezone: 'Asia/Tokyo' });

    expect(await headersSent(actor, { timezoneHeader: 'Timezone' })).toEqual({
      'Accept-Language': 'fr-FR',
      Timezone: 'Asia/Tokyo',
      Authorization: 'Bearer t',
    });
  });

  it('gives way to the header a call writes, however it is cased', async () => {
    const actor = alice();
    actor.useLocale({ language: 'fr-FR' });

    const sent = await headersSent(actor, {}, { 'accept-language': 'de-DE' });

    expect(sent).toEqual({ Authorization: 'Bearer t', 'accept-language': 'de-DE' });
  });

  it('fails a call rather than drop a time zone the back was given no header for', async () => {
    const actor = alice();
    actor.useLocale({ timezone: 'Asia/Tokyo' });

    await expect(headersSent(actor)).rejects.toThrow(/timezoneHeader/);
  });

  it('gives way to the language its credentials send', async () => {
    const actor = alice();
    actor.useLocale({ language: 'fr-FR' });

    expect(await headersSent(actor, {}, undefined, { 'Accept-Language': 'it-IT' })).toEqual({ 'Accept-Language': 'it-IT' });
  });

  it('adds nothing for an actor given none', async () => {
    expect(await headersSent(alice(), { timezoneHeader: 'Timezone' })).toEqual({ Authorization: 'Bearer t' });
  });

  it('takes the time zone header with a sender of the project too', () => {
    const send = async () => ({ status: 200, headers: {}, body: undefined });

    expect(resolveTransports({ sendRequest: send, timezoneHeader: 'Timezone' }).http?.timezoneHeader).toBe('Timezone');
    expect(resolveTransports({ sendRequest: { baseUrl: 'http://x' }, timezoneHeader: 'Timezone' }).http?.timezoneHeader).toBe('Timezone');
  });

  it('refuses an actor class declaring a member of that name', () => {
    class Speaker extends Actor {
      override useLocale(): void {}
    }

    expect(() => new ActorTypeRegistry().define('speaker', Speaker)).toThrow(/declares useLocale/);
  });
});

describe('the browser following the acting actor', () => {
  function browser() {
    const applied: Adapters.Locale[] = [];
    const locales = new BrowserLocales(() => ({ useLocale: async (locale: Adapters.Locale) => void applied.push(locale) }));
    return { applied, locales };
  }

  it('changes only when the actor to act has another locale, and gives back the configured one', async () => {
    const { applied, locales } = browser();
    const french = alice();
    french.useLocale({ language: 'fr-FR' });

    await locales.follow(alice());
    await locales.follow(french);
    await locales.follow(french);
    await locales.follow(alice());

    expect(applied).toEqual([{ language: 'fr-FR' }, {}]);
  });

  it('applies again after an attempt that failed, whoever acts next', async () => {
    const applied: Adapters.Locale[] = [];
    let failing = false;
    const locales = new BrowserLocales(() => ({
      useLocale: async (locale: Adapters.Locale) => {
        if (failing) throw new Error('page gone');
        applied.push(locale);
      },
    }));
    const french = alice();
    french.useLocale({ language: 'fr-FR' });
    await locales.follow(french);
    failing = true;
    await expect(locales.follow(alice())).rejects.toThrow('page gone');
    failing = false;

    await locales.follow(french);

    expect(applied).toEqual([{ language: 'fr-FR' }, { language: 'fr-FR' }]);
  });

  it('applies it again in the next scenario', async () => {
    const { applied, locales } = browser();
    const french = alice();
    french.useLocale({ language: 'fr-FR' });

    await locales.follow(french);
    locales.forget();
    await locales.follow(french);

    expect(applied).toHaveLength(2);
  });
});
