import { Window } from '../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { HubPanel } from '../../../../../src/report/pages/shared/hub/hub-offer';
import { hubPanelPageOf } from './hub-panel-page';
import { withServedScriptsInlined } from '../../../shell/served/served-scripts-inlined';
import { STATIC_SITE_MARK } from '../../../../../src/report/shell/served/served-page';
import { asServedAt } from '../../../../entry-points/server/served-page-fixture';

let window: Window;

afterEach(async () => {
  await window.happyDOM.close();
});

const marketplace: HubPanel = { owner: { kind: 'application', name: 'Marketplace' }, name: 'Marketplace', view: { conflicting: false, missing: [] } };

/** The panel on a served page; `answers` stands for the server, by the address asked. */
async function page(panel: HubPanel, answers: Record<string, { ok: boolean; body: unknown }> = {}, remembered = false): Promise<{ document: Document; sent: { address: string; body: unknown }[] }> {
  window = new Window({ url: 'http://localhost/applications/Marketplace/' });
  const sent: { address: string; body: unknown }[] = [];
  if (remembered) window.localStorage.setItem('semantic-cucumber.hubOffer.application:Marketplace', 'local');
  Object.assign(window, {
    fetch: (address: string, init: { body: string }) => {
      // The page around the panel tells the server it is open: a server that never answers leaves it be.
      if (address.endsWith('/presence')) return new Promise(() => undefined);
      sent.push({ address, body: JSON.parse(init.body) });
      const answer = answers[address] ?? { ok: false, body: {} };
      return Promise.resolve({ ok: answer.ok, json: () => Promise.resolve(answer.body) });
    },
  });
  window.document.write(asServedAt(window.location.href, hubPanelPageOf(panel, 'fr', new Date('2026-10-07T12:00:00Z'))));
  await window.happyDOM.waitUntilComplete();
  return { document: window.document as unknown as Document, sent };
}

const settle = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 10));
};

describe("the offer to share an application's results", () => {
  it('is offered under the title while no repository is associated, and not again once declined', async () => {
    const { document } = await page(marketplace);

    expect(document.getElementById('hubOffer')?.hidden).toBe(false);
    expect(document.querySelector('#hubOffer h2')?.textContent).toBe("Passez à l'étape supérieure");
    (document.getElementById('hubLater') as HTMLElement).click();
    expect(window.localStorage.getItem('semantic-cucumber.hubOffer.application:Marketplace')).toBe('local');
    expect((await page(marketplace, {}, true)).document.getElementById('hubOffer')?.hidden).toBe(true);
  });

  it('associates the repository typed, then lists the files written and offers to publish', async () => {
    const { document, sent } = await page(marketplace, {
      '/__semantic-cucumber/hub': { ok: true, body: { written: [{ project: 'api', file: '/w/api/semantic-cucumber.json', outcome: 'changed' }, { project: 'catalog', file: '/w/catalog/semantic-cucumber.json', outcome: 'changed' }] } },
    });

    (document.querySelector('[data-hub-open]') as HTMLElement).click();
    expect(document.getElementById('hubCreate')?.hidden).toBe(false);
    (document.getElementById('hubUrl') as HTMLInputElement).value = 'git@gitlab.com:team/shop-semantic.git';
    (document.getElementById('hubSave') as HTMLElement).click();
    await settle();

    expect(sent).toEqual([{ address: '/__semantic-cucumber/hub', body: { owner: { kind: 'application', name: 'Marketplace' }, url: 'git@gitlab.com:team/shop-semantic.git' } }]);
    expect(document.getElementById('hubSaved')?.hidden).toBe(false);
    expect(document.querySelector('#hubFiles b')?.textContent).toBe('Accès vérifié. 2 fichiers modifiés, à commiter dans chaque projet :');
  });

  it('says why the repository was refused, and stays on the step', async () => {
    const { document } = await page(marketplace, { '/__semantic-cucumber/hub': { ok: false, body: { said: 'Accès refusé : …' } } });

    (document.querySelector('[data-hub-open]') as HTMLElement).click();
    (document.getElementById('hubSave') as HTMLElement).click();
    await settle();

    expect(document.getElementById('hubError')?.textContent).toBe('Accès refusé : …');
    expect(document.getElementById('hubCreate')?.hidden).toBe(false);
  });

  it('asks a project of no application what the repository holds, and sends the application it joins', async () => {
    const lone: HubPanel = { owner: { kind: 'project', id: 'customers' }, name: 'customers', view: { conflicting: false, missing: [] }, applications: ['Marketplace'] };
    const { document, sent } = await page(lone, { '/__semantic-cucumber/hub': { ok: true, body: { written: [] } } });

    (document.querySelector('[data-hub-open]') as HTMLElement).click();
    expect(document.getElementById('hubChoose')?.hidden).toBe(false);
    (document.querySelector('#hubKinds input[value=application]') as HTMLInputElement).click();
    (document.getElementById('hubJoining') as HTMLInputElement).value = 'Marketplace';
    (document.getElementById('hubNext') as HTMLElement).click();
    (document.getElementById('hubSave') as HTMLElement).click();
    await settle();

    expect(sent[0]?.body).toEqual({ owner: { kind: 'project', id: 'customers', joining: 'Marketplace' }, url: '' });
  });
});

describe('an associated repository, under the title', () => {
  const associated: HubPanel = { ...marketplace, view: { url: 'git@gitlab.com:team/shop-semantic.git', conflicting: false, missing: ['front'], publishedAt: new Date('2026-10-07T10:00:00Z'), pending: 'run' } };

  it('names the repository with what changes it, and leaves every other gesture to the notice below', async () => {
    const { document } = await page(associated);
    const [which] = Array.from(document.querySelectorAll('#hubLine .hub-line-row'));

    expect(which?.querySelector('code')?.textContent).toBe('git@gitlab.com:team/shop-semantic.git');
    expect(which?.querySelector('[data-hub-open]')).not.toBeNull();
    expect(document.querySelector('#hubLine [data-hub-publish], #hubLine [data-hub-fetch]')).toBeNull();
  });

  it('says the repository, when this machine last published, and the services that do not declare it yet', async () => {
    const { document } = await page(associated);
    const line = document.getElementById('hubLine');

    expect(line?.hidden).toBe(false);
    expect(line?.querySelector('code')?.textContent).toBe('git@gitlab.com:team/shop-semantic.git');
    expect(line?.textContent).toContain('publié depuis ce poste mercredi 7 octobre');
    expect(line?.querySelector('.hub-warn span')?.textContent).toBe('Pas encore déclaré par front.');
    expect(line?.querySelector('.hub-warn button')?.textContent).toBe("L'écrire dans leurs fichiers");
  });

  it('publishes on demand, and says what was sent', async () => {
    const { document, sent } = await page(associated, { '/__semantic-cucumber/hub/publish': { ok: true, body: { pushed: true, projects: 3, url: 'git@gitlab.com:team/shop-semantic.git' } } });

    (document.querySelector('#hubToDo [data-hub-publish]') as HTMLElement).click();
    await settle();

    expect(sent).toContainEqual({ address: '/__semantic-cucumber/hub/publish', body: { owner: { kind: 'application', name: 'Marketplace' } } });
    expect(document.getElementById('hubOutcome')?.textContent).toBe('3 projets publiés sur git@gitlab.com:team/shop-semantic.git, avec leurs pages : le pipeline du dépôt les met en ligne.');
  });

  it('offers to publish only what is left, the reason beside its button', async () => {
    const pageOf = async (pending?: 'run' | 'library' | 'modified'): Promise<Document> => {
      const { pending: _left, ...rest } = associated.view;
      return (await page({ ...associated, view: pending === undefined ? rest : { ...rest, pending } })).document;
    };

    const upToDate = await pageOf();
    expect(upToDate.getElementById('hubLine')?.textContent).toContain('à jour');
    expect((upToDate.getElementById('hubToDo') as unknown as HTMLElement).hidden).toBe(true);
    const library = await pageOf('library');
    expect(library.querySelector('#hubPending span')?.textContent).toBe('Nouvelle version de semantic-cucumber : pages à mettre à jour');
    expect(library.querySelector('#hubPending [data-hub-publish]')?.textContent).toBe('Publier');
    expect((library.getElementById('hubToDo') as unknown as HTMLElement).hidden).toBe(false);
    const modified = await pageOf('modified');
    expect(modified.querySelector('#hubPending span')?.textContent).toBe('Dernier run sur un arbre modifié : commitez, relancez les tests, puis publiez.');
    expect(modified.querySelector('#hubPending [data-hub-publish]')).toBeNull();
  });

  it('says in the same notice when the repository holds results this machine has not seen, the fetch first', async () => {
    const { pending: _left, ...upToDate } = associated.view;
    const { document } = await page({ ...associated, view: upToDate }, { '/__semantic-cucumber/hub/news': { ok: true, body: { news: 'new' } } });
    await settle();
    const news = document.getElementById('hubNews');

    expect((document.getElementById('hubToDo') as unknown as HTMLElement).hidden).toBe(false);
    expect(news?.hidden).toBe(false);
    expect(document.getElementById('hubNewsText')?.textContent).toBe('De nouveaux résultats ont été publiés sur le dépôt.');
    expect(news?.querySelector('[data-hub-fetch]')?.textContent).toBe('Récupérer');
  });

  it('names under the notice the cases the repository brings, project by project, the losses apart', async () => {
    const cases = [
      { project: 'demo-shop-inventory', moves: [{ said: 'Release the stock of an order : nominal, non autorisé', down: false }] },
      { project: 'demo-shop-orders', moves: [{ said: 'Cancel an order a perdu non autorisé', down: true }] },
    ];
    const { document } = await page(associated, { '/__semantic-cucumber/hub/news': { ok: true, body: { news: 'new', cases } } });
    await settle();
    const list = document.getElementById('hubNewsCases') as unknown as HTMLElement;

    expect(list.hidden).toBe(false);
    expect(Array.from(list.children).map((line) => `${line.tagName}:${line.className}:${line.textContent}`)).toEqual([
      'DT::demo-shop-inventory',
      'DD::Release the stock of an order : nominal, non autorisé',
      'DT::demo-shop-orders',
      'DD:down:Cancel an order a perdu non autorisé',
    ]);
    expect((document.getElementById('hubNewsMore') as unknown as HTMLElement).hidden).toBe(true);
  });

  it('shows four lines of cases, the others behind a button that unfolds and folds them', async () => {
    const moves = (names: string[]) => names.map((said) => ({ said, down: false }));
    const cases = [
      { project: 'orders', moves: moves(['A', 'B', 'C']) },
      { project: 'inventory', moves: moves(['D', 'E']) },
      { project: 'notifications', moves: moves(['F']) },
    ];
    const { document } = await page(associated, { '/__semantic-cucumber/hub/news': { ok: true, body: { news: 'new', cases } } });
    await settle();
    const shown = (): string[] => Array.from(document.getElementById('hubNewsCases')!.children).filter((line) => !(line as unknown as HTMLElement).hidden).map((line) => line.textContent ?? '');
    const more = document.getElementById('hubNewsMore') as unknown as HTMLButtonElement;

    expect(shown()).toEqual(['orders', 'A', 'B', 'C', 'inventory', 'D']);
    expect(more.textContent).toBe('Voir les 2 autres');

    more.click();
    expect(shown()).toEqual(['orders', 'A', 'B', 'C', 'inventory', 'D', 'E', 'notifications', 'F']);
    expect(more.textContent).toBe('Voir moins');

    more.click();
    expect(shown()).toHaveLength(6);
  });

  it('keeps the notice to its sentence when no case moved', async () => {
    const { document } = await page(associated, { '/__semantic-cucumber/hub/news': { ok: true, body: { news: 'new' } } });
    await settle();

    expect((document.getElementById('hubNewsCases') as unknown as HTMLElement).hidden).toBe(true);
  });

  it('says nothing when the repository holds nothing new', async () => {
    const { document } = await page(associated, { '/__semantic-cucumber/hub/news': { ok: true, body: { news: 'none' } } });
    await settle();

    expect((document.getElementById('hubNews') as unknown as HTMLElement).hidden).toBe(true);
  });

  it('says what the server is doing while it publishes, and lets the dialog close only once it is done', async () => {
    const { document } = await page(associated);

    (document.querySelector('#hubToDo [data-hub-publish]') as HTMLElement).click();

    expect(document.getElementById('hubDoneTitle')?.textContent).toBe('Publication en cours');
    expect(document.getElementById('hubOutcome')?.classList.contains('busy')).toBe(true);
    expect(document.getElementById('hubOutcome')?.textContent).toContain('quelques secondes');
    expect((document.getElementById('hubDoneClose') as unknown as HTMLElement).hidden).toBe(true);
    await settle();
    expect((document.getElementById('hubDoneClose') as unknown as HTMLElement).hidden).toBe(false);
  });

  it('stays out of a page exported for Pages, which has no server to send to', async () => {
    window = new Window({ url: 'https://team.gitlab.io/shop-semantic/applications/Marketplace/' });
    const published = (panel: HubPanel) => withServedScriptsInlined(hubPanelPageOf(panel, 'fr', new Date()).replace('<head>', `<head>${STATIC_SITE_MARK}`));
    window.document.write(published(associated));
    await window.happyDOM.waitUntilComplete();
    expect((window.document.getElementById('hubLine') as unknown as HTMLElement).hidden).toBe(true);
    await window.happyDOM.close();

    window = new Window({ url: 'https://team.gitlab.io/shop-semantic/applications/Marketplace/' });
    window.document.write(published(marketplace));
    await window.happyDOM.waitUntilComplete();
    expect((window.document.getElementById('hubOffer') as unknown as HTMLElement).hidden).toBe(true);
  });

  it('fetches on demand, says what came in, and when this machine last fetched', async () => {
    const fetchedBefore = { ...associated, view: { ...associated.view, fetchedAt: new Date('2026-10-06T09:00:00Z') } };
    const { document, sent } = await page(fetchedBefore, {
      '/__semantic-cucumber/hub/news': { ok: true, body: { news: 'new' } },
      '/__semantic-cucumber/hub/fetch': { ok: true, body: { added: 4, projects: 3, url: 'git@gitlab.com:team/shop-semantic.git' } },
    });
    await settle();

    expect(document.getElementById('hubLine')?.textContent).toContain('récupéré mardi 6 octobre');
    (document.querySelector('#hubNews [data-hub-fetch]') as HTMLElement).click();
    await settle();

    expect(sent).toContainEqual({ address: '/__semantic-cucumber/hub/fetch', body: { owner: { kind: 'application', name: 'Marketplace' } } });
    expect(document.getElementById('hubDoneTitle')?.textContent).toBe('Récupéré');
    expect(document.getElementById('hubOutcome')?.classList.contains('busy')).toBe(false);
    expect(document.getElementById('hubOutcome')?.textContent).toBe('4 nouveaux points récupérés de git@gitlab.com:team/shop-semantic.git : les courbes et les rapports en tiennent compte.');
  });

  it('invites to wire the CI once a publication went through', async () => {
    const { document } = await page(associated, { '/__semantic-cucumber/hub/publish': { ok: true, body: { pushed: true, projects: 3, url: 'git@gitlab.com:team/shop-semantic.git' } } });

    expect(document.getElementById('hubInvite')?.hidden).toBe(true);
    (document.querySelector('#hubToDo [data-hub-publish]') as HTMLElement).click();
    await settle();

    expect(document.getElementById('hubInvite')?.hidden).toBe(false);
    expect(document.querySelector('#hubInvite [data-guide-link]')?.getAttribute('href')).toBe('/applications/Marketplace/ci');
  });

  it("leads from the repository's line to the guide's own page, but not from that page", async () => {
    const { document } = await page(associated);

    expect(document.querySelector('#hubLine [data-guide-link]')?.getAttribute('href')).toBe('/applications/Marketplace/ci');
    expect(document.getElementById('hubGuide')).toBeNull();
    expect(hubPanelPageOf(associated, 'fr', new Date(), true)).not.toMatch(/<a [^>]*data-guide-link|id="hubLine"|id="hubToDo"/);
  });

  it('spins on the link while the guide\'s page loads, and stops when the page comes back from the history', async () => {
    const { document } = await page(associated);
    const link = document.querySelector('#hubLine [data-guide-link]') as HTMLElement;
    link.addEventListener('click', (event) => event.preventDefault());

    link.click();
    expect(link.classList.contains('busy')).toBe(true);

    window.dispatchEvent(new window.Event('pageshow'));
    expect(link.classList.contains('busy')).toBe(false);
  });

  it('is not offered before a repository is associated', async () => {
    const { document } = await page(marketplace);

    expect(document.querySelector('#hubLine [data-guide-link]')).toBeNull();
  });

  it('writes the repository in the files of the services that lack it, the wait and the files written in a dialog', async () => {
    const { document, sent } = await page(associated, { '/__semantic-cucumber/hub': { ok: true, body: { written: [{ project: 'front', file: '/work/front/semantic-cucumber.json', outcome: 'written' }] } } });

    (document.querySelector('#hubLine .hub-warn [data-hub-declare]') as HTMLElement).click();

    expect((document.getElementById('hub') as HTMLDialogElement).open).toBe(true);
    expect(document.getElementById('hubOutcome')?.className).toBe('hub-check busy');
    await settle();
    expect(sent).toContainEqual({ address: '/__semantic-cucumber/hub', body: { owner: { kind: 'application', name: 'Marketplace' }, url: 'git@gitlab.com:team/shop-semantic.git' } });
    expect(document.getElementById('hubDoneTitle')?.textContent).toBe('Dépôt déclaré');
    expect(document.getElementById('hubOutcome')?.textContent).toContain('/work/front/semantic-cucumber.json');
    expect(document.querySelector('#hubDone [data-hub-publish]')).toBeNull();
    expect(document.getElementById('hubInvite')?.hidden).toBe(true);
  });

  it('says in the dialog why the repository could not be written', async () => {
    const { document } = await page(associated, { '/__semantic-cucumber/hub': { ok: false, body: { said: 'Fichier illisible' } } });

    (document.querySelector('#hubLine .hub-warn [data-hub-declare]') as HTMLElement).click();
    await settle();

    expect(document.getElementById('hubOutcome')?.textContent).toBe('Fichier illisible');
    expect(document.getElementById('hubDoneClose')?.hidden).toBe(false);
  });
});
