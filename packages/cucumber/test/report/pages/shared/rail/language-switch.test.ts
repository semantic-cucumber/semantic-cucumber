import { Window } from '../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import { renderServerHome } from '../../../../../src/report/pages/server-home/server-home-page';
import { renderProjectHome } from '../../../../../src/report/pages/project/project-home-page';
import { projectRail } from '../../../../../src/report/pages/shared/rail/project-rail';
import { renderFromModel } from '../../../../../src/report/pages/run-report/document/render-report';
import { buildReportModel } from '../../../../../src/model/judgements/project/model';
import type { CheckResult } from '../../../../../src/model/check';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { asServedAt } from '../../../../entry-points/server/served-page-fixture';

let window: Window;

afterEach(async () => {
  await window.happyDOM.close();
});

interface Posted {
  readonly address: string;
  readonly body: unknown;
}

async function open(page: string, url = 'http://localhost/'): Promise<{ document: Document; posted: Posted[]; reloaded: () => number }> {
  window = new Window({ url });
  const posted: Posted[] = [];
  let reloads = 0;
  const fetch = (address: string, init?: { body?: string }): Promise<unknown> => {
    if (address === '/settings') {
      posted.push({ address, body: JSON.parse(init?.body ?? 'null') });
      const refused = (JSON.parse(init?.body ?? '{}') as { value?: string }).value === '80';
      return Promise.resolve({ ok: !refused, text: () => Promise.resolve('the port must be between 1024 and 65535') });
    }
    if (address === '/__semantic-cucumber/settings') return Promise.resolve({ ok: true, json: () => Promise.resolve({ port: 4242, file: '/home/me/semantic-cucumber/config.json' }) });
    return new Promise(() => undefined);
  };
  Object.assign(window, { fetch });
  Object.defineProperty(window.location, 'reload', { value: () => (reloads += 1), configurable: true });
  window.document.write(asServedAt(window.location.href, page));
  await window.happyDOM.waitUntilComplete();
  return { document: window.document as unknown as Document, posted, reloaded: () => reloads };
}

const choices = (document: Document): string[] =>
  Array.from(document.querySelectorAll('#languageMenu [data-locale]')).map((option) => `${option.querySelector('svg.locale-flag') ? 'flag ' : ''}${option.textContent}${option.getAttribute('aria-selected') === 'true' ? ' (on)' : ''}`);

describe('the settings at the foot of the rail of the home pages', () => {
  it('offers each language with its flag and named in itself, the current one marked, on both homes', async () => {
    const project = await open(renderProjectHome({ hasRun: false, project: 'shop', canRun: true, locale: 'fr' }));
    expect(choices(project.document)).toEqual(['flag English', 'flag Français (on)']);
    expect(project.document.getElementById('settingsButton')?.textContent).toBe('Réglages');
    await window.happyDOM.close();

    const server = await open(renderServerHome([], 'en'));
    expect(choices(server.document)).toEqual(['flag English (on)', 'flag Français']);
  });

  it('opens its panel from its button, and closes it on Escape', async () => {
    const { document } = await open(renderProjectHome({ hasRun: false, project: 'shop', canRun: true, locale: 'en' }));
    const menu = document.getElementById('settingsPanel') as HTMLElement;

    (document.getElementById('settingsButton') as HTMLElement).click();
    expect(menu.hidden).toBe(false);

    menu.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }) as unknown as Event);
    expect(menu.hidden).toBe(true);
  });

  it("writes the user's setting, which the report reads too, and comes back in the language chosen", async () => {
    const { document, posted, reloaded } = await open(renderProjectHome({ hasRun: false, project: 'shop', canRun: true, locale: 'en' }));

    (document.querySelector('[data-locale="fr"]') as HTMLElement).click();
    await window.happyDOM.waitUntilComplete();

    expect(posted).toEqual([{ address: '/settings', body: { key: 'locale', value: 'fr' } }]);
    expect(window.localStorage.getItem('semantic-cucumber.locale')).toBe('fr');
    expect(reloaded()).toBe(1);
  });

  it('is hidden on a page written to a file, which cannot write the setting', async () => {
    const { document } = await open(renderProjectHome({ hasRun: false, project: 'shop', locale: 'en' }), 'file:///tmp/semantic-report.html');

    expect((document.getElementById('railSettings') as HTMLElement).hidden).toBe(true);
  });

  it("shows, once opened, the port of the served pages and the file that keeps the user's settings, as the report's gear does", async () => {
    const { document } = await open(renderServerHome([], 'en'));

    (document.getElementById('settingsButton') as HTMLElement).click();
    await window.happyDOM.waitUntilComplete();

    expect((document.getElementById('settingsPort') as HTMLElement).hidden).toBe(false);
    expect((document.getElementById('settingsPortValue') as HTMLInputElement).value).toBe('4242');
    expect(document.getElementById('settingsFile')?.textContent).toBe('Your settings: /home/me/semantic-cucumber/config.json');
  });

  it('writes the port, saying it holds from the next start, or why it was refused', async () => {
    const { document, posted } = await open(renderServerHome([], 'en'));
    (document.getElementById('settingsButton') as HTMLElement).click();
    await window.happyDOM.waitUntilComplete();
    const port = document.getElementById('settingsPortValue') as HTMLInputElement;
    const note = document.getElementById('settingsNote') as HTMLElement;

    port.value = '4343';
    (document.getElementById('settingsPortSave') as HTMLElement).click();
    await window.happyDOM.waitUntilComplete();
    expect(posted.at(-1)).toEqual({ address: '/settings', body: { key: 'port', value: '4343' } });
    expect(note.textContent).toBe('Saved — applied at the next launch.');

    port.value = '80';
    (document.getElementById('settingsPortSave') as HTMLElement).click();
    await window.happyDOM.waitUntilComplete();
    expect(note.textContent).toBe('the port must be between 1024 and 65535');
    expect(note.classList.contains('bad')).toBe(true);
  });
});

describe('a report served beside the rail', () => {
  const report = (rail: boolean) =>
    renderFromModel(buildReportModel({ models: [], actions: [], families: [], featureFiles: 0, stepFiles: 0 } as unknown as CheckResult), {
      locale: 'fr',
      ...(rail ? { rail: projectRail([], createTranslator(CATALOGS.fr, 'fr'), 'fr') } : {}),
    });

  async function read(page: string, url: string, kept?: string): Promise<Document> {
    window = new Window({ url });
    Object.assign(window, { fetch: () => new Promise(() => undefined) });
    if (kept !== undefined) window.localStorage.setItem('semantic-cucumber.locale', kept);
    window.document.write(asServedAt(window.location.href, page));
    await window.happyDOM.waitUntilComplete();
    return window.document as unknown as Document;
  }

  // The rail is written by the server in the user's language: the report beside it reads in the same one.
  it("reads in the server's language, whatever the browser kept or the address asks", async () => {
    expect((await read(report(true), 'http://localhost/projects/shop/#lang=en', 'en')).documentElement.lang).toBe('fr');
  });

  it('keeps, without the rail, the reader’s own choice over the run’s', async () => {
    expect((await read(report(false), 'http://localhost/report.html', 'en')).documentElement.lang).toBe('en');
  });
});
