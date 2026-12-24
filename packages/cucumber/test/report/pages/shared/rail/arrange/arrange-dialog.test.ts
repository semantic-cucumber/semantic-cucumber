import { Window } from '../../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { ProjectChoice } from '../../../../../../src/workspace/registry/applications/project-choices';
import type { GroupingHint } from '../../../../../../src/model/judgements/application/application-exchanges';
import { renderServerHome } from '../../../../../../src/report/pages/server-home/server-home-page';
import { asServedAt } from '../../../../../entry-points/server/served-page-fixture';

let window: Window;

afterEach(async () => {
  await window.happyDOM.close();
});

const projects: ProjectChoice[] = [
  { id: 'api', name: 'payments', path: '/work/api', application: 'Marketplace', hub: 'git@gitlab.com:team/shop-semantic.git', live: true, current: false },
  { id: 'front', name: 'storefront', path: '/work/front', application: 'Marketplace', live: true, current: false },
  { id: 'orders', name: 'orders', path: '/work/orders', application: 'shop', live: true, current: false },
  { id: 'user', name: 'customers', path: '/work/user', live: true, current: false },
];

interface Posted {
  readonly address: string;
  readonly body: unknown;
}

/** The server's home, served, with a server that answers the dialog's write by `answer`. */
async function home(answer: { status: number; body: unknown }, url = 'http://localhost/', hint?: GroupingHint) {
  window = new Window({ url });
  const posted: Posted[] = [];
  let reloaded = 0;
  const fetch = (address: string, init?: { body?: string }): Promise<unknown> => {
    if (!address.startsWith('/__semantic-cucumber/applications')) return new Promise(() => undefined);
    posted.push({ address, body: JSON.parse(init?.body ?? '{}') });
    return Promise.resolve({ ok: answer.status === 200, text: () => Promise.resolve(JSON.stringify(answer.body)) });
  };
  Object.assign(window, { fetch });
  Object.defineProperty(window.location, 'reload', { value: () => (reloaded += 1), configurable: true });
  window.document.write(asServedAt(window.location.href, renderServerHome(projects, 'fr', undefined, new Date(), hint)));
  await window.happyDOM.waitUntilComplete();
  const document = window.document as unknown as Document;
  const name = document.getElementById('arrangeName') as HTMLInputElement;
  return {
    document,
    posted,
    reloaded: () => reloaded,
    open: () => (document.getElementById('arrangeOpen') as HTMLElement).click(),
    type: (value: string) => {
      name.value = value;
      name.dispatchEvent(new window.Event('input') as unknown as Event);
    },
    tick: (id: string) => {
      const box = document.querySelector(`[data-id="${id}"]`) as HTMLInputElement;
      box.checked = !box.checked;
      box.dispatchEvent(new window.Event('change', { bubbles: true }) as unknown as Event);
    },
    rows: () => Array.from(document.querySelectorAll('.arr-row')).map((row) => `${row.querySelector('b')?.textContent} | ${(row.lastElementChild as HTMLElement).textContent}`),
    count: () => document.getElementById('arrangeCount')?.textContent,
    save: async () => {
      (document.getElementById('arrangeSave') as HTMLElement).click();
      await window.happyDOM.waitUntilComplete();
    },
  };
}

describe('arranging projects into an application from the rail', () => {
  it('ticks the members of the application named, and says on each line what will change', async () => {
    const page = await home({ status: 200, body: { written: [] } });

    page.open();
    page.type('Marketplace');
    page.tick('user');
    page.tick('front');
    page.tick('orders');

    expect(Array.from(page.document.querySelectorAll('.arr-group h3')).map((title) => title.textContent)).toEqual(['Marketplace', 'Sans application', 'shop']);
    expect(page.rows()).toEqual(['payments | Marketplace', 'storefront | sera retiré de Marketplace', 'customers | rejoindra Marketplace', 'orders | quittera shop']);
    expect(page.count()).toBe('3 fichiers à modifier.');
  });

  it('offers to save only once something changes', async () => {
    const page = await home({ status: 200, body: { written: [] } });

    page.open();
    page.type('Marketplace');

    expect(page.count()).toBe('Aucun fichier à modifier.');
    expect((page.document.getElementById('arrangeSave') as HTMLButtonElement).disabled).toBe(true);
  });

  it('sends the name and the members, shows the lines written, and reloads the rail on closing', async () => {
    const written = [{ project: 'customers', file: '/work/user/semantic-cucumber.json', outcome: 'created', to: 'Marketplace' }];
    const page = await home({ status: 200, body: { written } });

    page.open();
    page.type(' Marketplace ');
    page.tick('user');
    await page.save();

    expect(page.posted).toEqual([{ address: '/__semantic-cucumber/applications', body: { application: 'Marketplace', members: ['api', 'front', 'user'] } }]);
    expect(page.document.getElementById('arrangeDoneSay')?.textContent).toBe('1 fichier modifié, à commiter dans son projet.');
    expect(page.document.querySelector('.arrange-files code')?.textContent).toBe('/work/user/semantic-cucumber.json (créé)');
    expect(page.document.querySelector('.arrange-files pre')?.textContent).toBe('+  "application": "Marketplace"');
    (page.document.getElementById('arrangeClose') as HTMLElement).click();
    expect(page.reloaded()).toBe(1);
  });

  it('says what the server refused, nothing written', async () => {
    const page = await home({ status: 409, body: { project: 'orders', reason: 'semantic-cucumber.json left as it is: it is not valid JSON' } });

    page.open();
    page.type('Marketplace');
    page.tick('orders');
    await page.save();

    expect(page.document.getElementById('arrangeError')?.textContent).toBe("Rien n'a été écrit — orders : semantic-cucumber.json left as it is: it is not valid JSON");
    expect(page.document.getElementById('arrangeDone')?.hidden).toBe(true);
  });

  it('lets the reader save again once the server refused', async () => {
    const page = await home({ status: 409, body: { project: 'orders', reason: 'not valid JSON' } });

    page.open();
    page.type('Marketplace');
    page.tick('orders');
    await page.save();

    expect((page.document.getElementById('arrangeSave') as HTMLButtonElement).disabled).toBe(false);
  });

  it('is not offered on a page opened as a file: no one would write', async () => {
    const page = await home({ status: 200, body: {} }, 'file:///work/report.html');

    expect((page.document.getElementById('arrangeOpen') as HTMLElement).hidden).toBe(true);
  });
});

/** What the page reaches of its screens: the commands they lend through the bridge. */
const pageCommands = () => (window as unknown as { __reportPage: { commands: Record<string, ((...args: unknown[]) => unknown) | undefined> } }).__reportPage.commands;

describe('the dialog offered to the page', () => {
  it('is lent to the page as a command through the bridge, nothing of it left on window', async () => {
    const page = await home({ status: 200, body: {} });

    expect((window as unknown as Record<string, unknown>).semanticArrange).toBeUndefined();
    pageCommands().arrange!('Marketplace');
    expect(page.document.getElementById('arrangeHub')?.hidden).toBe(false);
  });

  it('does nothing when called from a page opened as a file: no one would write', async () => {
    const page = await home({ status: 200, body: {} }, 'file:///work/report.html');
    pageCommands().arrange?.('Marketplace');

    expect((page.document.getElementById('arrange') as HTMLDialogElement).open).toBe(false);
  });

  it('says once to the page that it is offered', async () => {
    window = new Window({ url: 'http://localhost/' });
    Object.assign(window, { fetch: () => new Promise(() => undefined) });
    const counting = '<script>window.offered = 0; document.addEventListener("semantic-cucumber:arrange", function(){ window.offered += 1; });</script>';
    window.document.write(asServedAt(window.location.href, renderServerHome(projects, 'fr', undefined, new Date())).replace('<body>', `<body>${counting}`));
    await window.happyDOM.waitUntilComplete();
    await new Promise((settled) => setTimeout(settled));

    expect((window as unknown as { offered: number }).offered).toBe(1);
  });
});

describe('the grouping hint of the rail', () => {
  const hint: GroupingHint = { projects: ['/work/user', '/work/api'], ticked: ['/work/user'], events: ['CustomerDeleted'], routes: [], application: 'Marketplace' };

  it('says in one line how many projects talk to each other, and opens the dialog on their application, the project ticked, the reason said', async () => {
    const page = await home({ status: 200, body: { written: [] } }, 'http://localhost/', hint);
    const said = page.document.getElementById('groupingHint') as HTMLElement;

    expect(said.hidden).toBe(false);
    expect(said.textContent).toBe("2 projets communiquent entre eux : les regrouper ? non, ils restent distincts");
    (said.querySelector('button') as HTMLElement).click();

    expect((page.document.getElementById('arrangeName') as HTMLInputElement).value).toBe('Marketplace');
    expect(page.document.getElementById('arrangeSuggest')?.textContent).toBe("customers et payments s'échangent CustomerDeleted : cochés pour vous. Décochez ce qui ne va pas ensemble.");
    expect(page.rows()).toContain('customers | rejoindra Marketplace');
    expect(page.count()).toBe('1 fichier à modifier.');
    expect(page.posted).toEqual([]);
  });

  it('ticks every project of the chain when none has an application, the dialog naming two events at most, the name left to choose', async () => {
    const page = await home({ status: 200, body: {} }, 'http://localhost/', { projects: ['/work/user', '/work/orders', '/work/front'], ticked: ['/work/user', '/work/orders', '/work/front'], events: ['A', 'B', 'C'], routes: [] });
    (page.document.querySelector('#groupingHint button') as HTMLElement).click();

    expect(page.document.getElementById('groupingHint')?.firstChild?.textContent).toBe("3 projets communiquent entre eux : ");
    expect(page.document.getElementById('arrangeSuggest')?.textContent).toBe("customers, orders et storefront s'échangent A, B, … : cochés pour vous. Décochez ce qui ne va pas ensemble.");
    expect((page.document.getElementById('arrangeName') as HTMLInputElement).value).toBe('');
    expect(Array.from(page.document.querySelectorAll('.arr-row.on b')).map((name) => name.textContent)).toEqual(['customers', 'storefront', 'orders']);
  });

  it('names the routes the projects call of each other in the dialog', async () => {
    const page = await home({ status: 200, body: {} }, 'http://localhost/', { ...hint, routes: ['GET /users/:id'] });
    (page.document.querySelector('#groupingHint button') as HTMLElement).click();

    expect(page.document.getElementById('groupingHint')?.firstChild?.textContent).toBe("2 projets communiquent entre eux : ");
    expect(page.document.getElementById('arrangeSuggest')?.textContent).toBe(
      "customers et payments s'échangent CustomerDeleted et s'appellent sur GET /users/:id : cochés pour vous. Décochez ce qui ne va pas ensemble.",
    );
  });

  it('is refused for its projects, sent by their ids, and goes without the page reloading', async () => {
    const page = await home({ status: 200, body: { refused: 2 } }, 'http://localhost/', hint);

    (page.document.querySelector('#groupingHint .rail-hint-no') as HTMLElement).click();
    await window.happyDOM.waitUntilComplete();

    expect(page.posted).toEqual([{ address: '/__semantic-cucumber/applications/refused', body: { members: ['user', 'api'] } }]);
    expect((page.document.getElementById('groupingHint') as HTMLElement).hidden).toBe(true);
    expect(page.reloaded()).toBe(0);
  });

  it('stays when the server could not keep the refusal', async () => {
    const page = await home({ status: 404, body: {} }, 'http://localhost/', hint);

    (page.document.querySelector('#groupingHint .rail-hint-no') as HTMLElement).click();
    await window.happyDOM.waitUntilComplete();

    expect((page.document.getElementById('groupingHint') as HTMLElement).hidden).toBe(false);
  });

  it('is not offered on a page opened as a file', async () => {
    const page = await home({ status: 200, body: {} }, 'file:///work/report.html', hint);

    expect((page.document.getElementById('groupingHint') as HTMLElement).hidden).toBe(true);
  });
});

describe("the repository of an application, in its management dialog", () => {
  it('shows the repository its services declare, opened on that application, and not when arranging a new one', async () => {
    const page = await home({ status: 200, body: {} });
    const document = page.document;

    pageCommands().arrange!('Marketplace');
    expect(document.getElementById('arrangeHub')?.hidden).toBe(false);
    expect((document.getElementById('arrangeHubUrl') as HTMLInputElement).value).toBe('git@gitlab.com:team/shop-semantic.git');

    pageCommands().arrange!('');
    expect(document.getElementById('arrangeHub')?.hidden).toBe(true);
  });
});


describe('a grouping hint over two projects of one name', () => {
  it('names each by its folder, and leaves unticked the one another project is named like, saying why', async () => {
    const namesakes: ProjectChoice[] = [
      { id: 'copy', name: 'payments', path: '/work/copy/payments', application: 'Marketplace', live: true, current: false },
      { id: 'repository', name: 'payments', path: '/repositories/payments', live: true, current: false },
      { id: 'front', name: 'storefront', path: '/work/front', application: 'Marketplace', live: true, current: false },
    ];
    const hint: GroupingHint = { projects: ['/repositories/payments', '/work/front'], ticked: [], events: ['PaymentTaken'], routes: [], application: 'Marketplace' };
    window = new Window({ url: 'http://localhost/' });
    Object.assign(window, { fetch: () => new Promise(() => undefined) });
    window.document.write(asServedAt(window.location.href, renderServerHome(namesakes, 'fr', undefined, new Date(), hint)));
    await window.happyDOM.waitUntilComplete();
    const document = window.document as unknown as Document;

    expect(document.getElementById('groupingHint')?.firstChild?.textContent).toBe("2 projets communiquent entre eux : ");
    (document.querySelector('#groupingHint .rail-hint-go') as HTMLElement).click();
    expect(document.getElementById('arrangeSuggest')?.textContent).toBe(
      "payments (repositories) et storefront s'échangent PaymentTaken. Un projet dont un autre porte le nom n'est pas coché : à vous de dire lequel va avec.",
    );
    expect((document.querySelector('[data-id="repository"]') as HTMLInputElement).checked).toBe(false);
  });
});
