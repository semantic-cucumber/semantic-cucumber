// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { HubPanel as Panel } from '../../../../../src/report/pages/shared/hub/hub-offer';
import { HubPanel } from '../../../../../src/report/pages/shared/hub/HubPanel';
import { hubPanelViewOf } from '../../../../../src/report/pages/shared/hub/hub-view';
import { renderScreen } from '../../../../../src/report/shell/start/render-screen';
import { pageContextOf, type ReportPlace, type Translate } from '../../../../../src/report/shell/start/page-context';
import type { Screen } from '../../../../../src/report/shell/start/screen-root';
import { takeOverScreens } from '../../../../../src/report/shell/start/take-over';
import { NO_NAVIGATION, type PageCommands } from '../../../../../src/report/shell/navigation/page-link';
import { ScreenGuard } from '../../../screen-guards/screen-guard';

// The panel as a page written in components shows it: written in Node, taken over in the browser, inside a screen of
// its page (the screen's container is the test's own).
const now = Date.parse('2026-10-30T12:00:00Z');
const translate = createTranslator(CATALOGS.en, 'en') as Translate;
const owner = { kind: 'application' as const, name: 'Shop' };
const panels: Record<string, Panel> = {
  'offer, application': { owner, name: 'Shop', view: { conflicting: false, missing: [] } },
  'offer, lone project': { owner: { kind: 'project', id: 'p1' }, name: 'tools', view: { conflicting: false, missing: [] }, applications: ['Shop', 'Back'] },
  'published, fetched, up to date': {
    owner,
    name: 'Shop',
    view: { url: 'git@x:shop.git', conflicting: false, missing: [], publishedAt: new Date(now - 3 * 3600_000), fetchedAt: new Date(now - 86400_000) },
  },
  conflicting: { owner, name: 'Shop', view: { url: 'git@x:shop.git', conflicting: true, missing: ['a'], pending: 'run' } },
  missing: { owner, name: 'Shop', view: { url: 'git@x:shop.git', conflicting: false, missing: ['ledger', 'archive'], pending: 'first' } },
  'pending modified': { owner, name: 'Shop', view: { url: 'git@x:shop.git', conflicting: false, missing: [], pending: 'modified' } },
};
const move = (said: string, down = false) => ({ said, down });
const news = {
  news: 'first',
  cases: [
    { project: 'orders', moves: [move('+2 cases'), move('+1 route'), move('+3 scenarios')] },
    { project: 'catalog', moves: [move('+1 case'), move('−4 pts', true)] },
    { project: 'ledger', moves: [] },
  ],
};
const answering: Record<string, Record<string, { ok: boolean; body: unknown }>> = {
  happy: {
    '/__semantic-cucumber/hub': { ok: true, body: { written: [{ project: 'orders', file: '/w/orders/semantic-cucumber.json' }] } },
    '/__semantic-cucumber/hub/publish': { ok: true, body: { pushed: true, projects: 3, url: 'git@x:shop.git' } },
    '/__semantic-cucumber/hub/fetch': { ok: true, body: { added: 2, url: 'git@x:shop.git' } },
  },
  failing: {
    '/__semantic-cucumber/hub': { ok: false, body: { said: 'Unreachable repository' } },
    '/__semantic-cucumber/hub/publish': { ok: false, body: {} },
    '/__semantic-cucumber/hub/fetch': { ok: false, body: { said: 'Refused' } },
  },
};
const NOWHERE: ReportPlace = { tagsAddress: null, served: false, site: false, file: false };
const SERVED: ReportPlace = { ...NOWHERE, served: true };
const sent: { readonly address: string; readonly body: unknown }[] = [];
let answers: Record<string, { ok: boolean; body: unknown }> = {};
let reloaded = 0;

beforeEach(() => {
  sent.length = 0;
  reloaded = 0;
  Object.assign(window, {
    fetch: (address: string, init?: { body?: string }) => {
      sent.push({ address, body: JSON.parse(init?.body ?? '{}') });
      const answer = address.endsWith('/news') ? { ok: answers === answering.happy, body: news } : (answers[address] ?? { ok: false, body: {} });
      return Promise.resolve({ ok: answer.ok, json: () => Promise.resolve(answer.body) });
    },
  });
  const dialogs = HTMLDialogElement.prototype as unknown as { showModal: () => void; close: () => void };
  dialogs.showModal = function (this: { open: boolean }) {
    this.open = true;
  };
  dialogs.close = function (this: { open: boolean }) {
    this.open = false;
  };
  Object.defineProperty(window.location, 'reload', { value: () => (reloaded += 1), configurable: true });
  localStorage.clear();
});

afterEach(() => {
  document.body.innerHTML = '';
});

const settle = async () => {
  for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setTimeout(resolve));
};

let commands: PageCommands = {};

function takenOver(panel: Panel, place: ReportPlace = SERVED, onGuide = false): void {
  commands = {};
  const view = hubPanelViewOf(panel, onGuide, (at) => `at ${at.toISOString().slice(0, 16)}`);
  const written = renderScreen(HubPanel, view, pageContextOf('en', translate));
  document.body.innerHTML = `<div data-screen="hub" data-screen-locale="en">${written}</div><script type="application/json" id="hubView">${JSON.stringify(view)}</script>`;
  takeOverScreens({ hub: HubPanel as Screen<never> }, document, pageContextOf('en', translate, {}, place, { navigation: NO_NAVIGATION, commands }));
}

const click = async (element: Element | null) => {
  (element as HTMLElement | null)?.click();
  await settle();
};
const byId = (id: string) => document.getElementById(id) as HTMLElement & { value: string; shownView?: unknown };

describe("the shared repository's panel, taken over by the page that shows it", () => {
  it('shows the view, all of it, and nothing else, in each state the gestures open, whatever the server answers', async () => {
    const guard = new ScreenGuard({ notText: [/\.(current|tool|state|placeholder)$/, /^create\.url$/, /^choose\.applications\./] });
    for (const [label, panel] of Object.entries(panels)) {
      for (const [answersLabel, given] of Object.entries(answering)) {
        for (const onGuide of [false, true]) {
          answers = given;
          takenOver(panel, SERVED, onGuide);
          await settle();
          const inspect = (state: string) =>
            guard.inspect(`${label}, ${answersLabel}${onGuide ? ', guide' : ''}: ${state}`, document.body, byId('hub').shownView);
          inspect('open');
          await click(byId('hubNewsMore'));
          inspect('news unfolded');
          await click(byId('hubNewsMore'));
          inspect('news folded again');
          await click(document.querySelector('[data-hub-open]'));
          inspect('dialog');
          if (byId('hubJoining')) {
            await click(byId('hubNext'));
            inspect('chose the project');
          }
          byId('hubUrl').value = 'git@x:shop.git';
          await click(byId('hubSave'));
          inspect('saved');
          await click(document.querySelector('#hubSaved [data-hub-publish]'));
          inspect('published');
          await click(document.querySelector('#hubDone [data-hub-close]'));
          await click(document.querySelector('[data-hub-fetch]'));
          inspect('fetched');
          await click(document.querySelector('[data-hub-declare]'));
          inspect('declared');
          document.body.innerHTML = '';
        }
      }
    }

    expect(guard.verdict()).toEqual({ misses: [], strays: [], unshown: [] });
  }, 60_000);

  it('stays out of a page no server serves, and offers nothing', async () => {
    answers = answering.happy!;
    takenOver(panels['offer, application']!, NOWHERE);
    await settle();

    expect(byId('hubOffer').hidden).toBe(true);
    commands.hubSend?.('/news', { owner }, () => undefined);
    expect(sent).toEqual([]);
  });

  it('offers to share until the reader declines, and not again on the next page', async () => {
    answers = answering.happy!;
    takenOver(panels['offer, application']!);
    await settle();
    expect(byId('hubOffer').hidden).toBe(false);

    await click(byId('hubLater'));
    expect(byId('hubOffer').hidden).toBe(true);
    takenOver(panels['offer, application']!);
    await settle();
    expect(byId('hubOffer').hidden).toBe(true);
  });

  it('asks the repository for its news once shown, and tells them, four lines of cases then the others on demand', async () => {
    answers = answering.happy!;
    takenOver(panels['published, fetched, up to date']!);
    await settle();

    expect(sent).toEqual([{ address: '/__semantic-cucumber/hub/news', body: { owner } }]);
    expect(byId('hubNewsText').textContent).toBe(CATALOGS.en['hub.news.first']);
    expect(Array.from(document.querySelectorAll('#hubNewsCases dd')).map((line) => (line as HTMLElement).hidden)).toEqual([false, false, false, false, true]);
    await click(byId('hubNewsMore'));
    expect(Array.from(document.querySelectorAll('#hubNewsCases dd')).map((line) => (line as HTMLElement).hidden)).toEqual([false, false, false, false, false]);
  });

  it('sends the repository typed for the application a lone project joins, then says the files written', async () => {
    answers = answering.happy!;
    takenOver(panels['offer, lone project']!);
    await settle();
    await click(document.querySelector('[data-hub-open]'));
    byId('hubJoining').value = 'Shop';
    byId('hubJoining').dispatchEvent(new Event('input'));
    await click(byId('hubNext'));
    byId('hubUrl').value = ' git@x:shop.git ';
    await click(byId('hubSave'));

    expect(sent.at(-1)).toEqual({
      address: '/__semantic-cucumber/hub',
      body: { owner: { kind: 'project', id: 'p1', joining: 'Shop' }, url: 'git@x:shop.git' },
    });
    expect(byId('hubSaved').hidden).toBe(false);
    expect(byId('hubFiles').querySelector('code')?.textContent).toBe('/w/orders/semantic-cucumber.json');
    await click(document.querySelector('#hubSaved [data-hub-close]'));
    expect(reloaded).toBe(1);
  });

  it('says why the repository was refused, and stays on the step', async () => {
    answers = answering.failing!;
    takenOver(panels['offer, application']!);
    await settle();
    await click(document.querySelector('[data-hub-open]'));
    await click(byId('hubSave'));

    expect(byId('hubError').textContent).toBe('Unreachable repository');
    expect(byId('hubError').className).toBe('hub-check ko');
    expect(byId('hubCreate').hidden).toBe(false);
  });

  it('publishes on demand from anywhere in the page, the dialog closable only once the server answered', async () => {
    answers = answering.happy!;
    takenOver(panels.missing!);
    await settle();
    await click(document.querySelector('#hubPending [data-hub-publish]'));

    expect(sent.at(-1)).toEqual({ address: '/__semantic-cucumber/hub/publish', body: { owner } });
    expect(byId('hubDoneTitle').textContent).toBe(CATALOGS.en['hub.done.title']);
    expect(byId('hubDoneClose').hidden).toBe(false);
    expect(byId('hubInvite').hidden).toBe(false);
  });

  it('asks a project of no application what its repository holds before creating it', async () => {
    answers = answering.happy!;
    takenOver(panels['offer, lone project']!);
    await settle();
    await click(document.querySelector('[data-hub-open]'));

    expect([byId('hubChoose').hidden, byId('hubCreate').hidden]).toEqual([false, true]);
  });

  it('publishes the results alone unless the reader asks for the pages, once told what they show', async () => {
    answers = answering.happy!;
    takenOver(panels['offer, application']!);
    await settle();
    await click(document.querySelector('[data-hub-open]'));
    byId('hubUrl').value = 'git@x:shop.git';
    await click(byId('hubSave'));
    const choice = (name: string) => document.querySelector(`#hubPages input[value=${name}]`) as HTMLInputElement;

    expect([choice('without').checked, choice('with').checked]).toEqual([true, false]);
    expect(byId('hubPages').textContent).toContain(CATALOGS.en['hub.pages.warning']);
    await click(document.querySelector('#hubSaved [data-hub-publish]'));
    expect(sent.at(-1)).toEqual({ address: '/__semantic-cucumber/hub/publish', body: { owner, pages: false } });
  });

  it('sends the pages when the reader asks for them, and keeps the choice the repository already made', async () => {
    answers = { ...answering.happy!, '/__semantic-cucumber/hub': { ok: true, body: { written: [], publishesPages: true } } };
    takenOver(panels['offer, application']!);
    await settle();
    await click(document.querySelector('[data-hub-open]'));
    byId('hubUrl').value = 'git@x:shop.git';
    await click(byId('hubSave'));

    expect((document.querySelector('#hubPages input[value=with]') as HTMLInputElement).checked).toBe(true);
    await click(document.querySelector('#hubSaved [data-hub-publish]'));
    expect(sent.at(-1)).toEqual({ address: '/__semantic-cucumber/hub/publish', body: { owner, pages: true } });
  });

  it('sends no choice from elsewhere in the page, even after a step that showed one was left', async () => {
    answers = answering.happy!;
    takenOver(panels.missing!);
    await settle();
    await click(document.querySelector('[data-hub-open]'));
    byId('hubUrl').value = 'git@x:shop.git';
    await click(byId('hubSave'));
    // Left with Escape, which reloads nothing.
    (byId('hub') as unknown as { close: () => void }).close();
    await click(document.querySelector('#hubPending [data-hub-publish]'));

    expect(sent.at(-1)).toEqual({ address: '/__semantic-cucumber/hub/publish', body: { owner } });
  });

  it('invites to wire the CI only once a publication went through', async () => {
    answers = answering.failing!;
    takenOver(panels.missing!);
    await settle();
    await click(document.querySelector('#hubPending [data-hub-publish]'));

    expect(byId('hubInvite').hidden).toBe(true);
  });

  it('offers no publication once the repository is taken out, the files cleared', async () => {
    answers = answering.happy!;
    takenOver(panels['published, fetched, up to date']!);
    await settle();
    await click(document.querySelector('[data-hub-open]'));
    byId('hubUrl').value = '';
    await click(byId('hubSave'));

    expect([byId('hubWarning').hidden, (document.querySelector('#hubSaved [data-hub-publish]') as HTMLElement).hidden]).toEqual([true, true]);
  });

  it('lends the guide page its exchanges', async () => {
    answers = answering.happy!;
    takenOver(panels['published, fetched, up to date']!, SERVED, true);
    await settle();

    expect(typeof commands.hubSend).toBe('function');
    expect((commands.hubData?.() as { dismissKey: string }).dismissKey).toBe('semantic-cucumber.hubOffer.application:Shop');
    expect((window as unknown as Record<string, unknown>).semanticHub).toBeUndefined();
  });
});
