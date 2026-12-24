import { Window } from '../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { ProjectChoice } from '../../../../src/workspace/registry/applications/project-choices';
import { projectAddresses, renderProjectHome } from '../../../../src/report/pages/project/project-home-page';
import { asServedAt } from '../../../entry-points/server/served-page-fixture';
import { withServedScriptsInlined } from '../../shell/served/served-scripts-inlined';

let window: Window;

afterEach(async () => {
  await window.happyDOM.close();
});

const projects: ProjectChoice[] = [
  { id: 'shop', name: 'shop', path: '/work/shop', live: true, current: true },
  { id: 'catalog', name: 'catalog', path: '/work/catalog', live: true, current: false },
];

/** A project's home with a server that accepts every write, as the reader sees it served or opened as a file. */
async function home(served = true) {
  window = new Window({ url: 'http://localhost/projects/shop/home' });
  const posted: { address: string; id: string }[] = [];
  const fetch = (address: string, init?: { body?: string }): Promise<unknown> => {
    // The page's other calls (presence, news) are left waiting: answered, they would poll again and again.
    if (!address.startsWith('/__semantic-cucumber/projects/')) return new Promise(() => undefined);
    posted.push({ address, id: (JSON.parse(init?.body ?? '{}') as { id: string }).id });
    return Promise.resolve({ ok: true, status: 200 });
  };
  Object.assign(window, { fetch });
  const page = renderProjectHome({ hasRun: false, project: 'shop', projectPath: '/work/shop', projects, locale: 'fr', addresses: projectAddresses('shop') });
  window.document.write(served ? asServedAt(window.location.href, page) : withServedScriptsInlined(page));
  await window.happyDOM.waitUntilComplete();
  const document = window.document as unknown as Document;
  const element = (selector: string) => document.querySelector(selector) as HTMLElement;
  return { document, posted, element, settle: () => new Promise((resolve) => setTimeout(resolve, 20)) };
}

describe("forgetting a project from its own page", () => {
  it('offers it in the head of a served page, none on a page opened as a file', async () => {
    expect((await home()).element('#forgetProject').hidden).toBe(false);
    await window.happyDOM.close();
    expect((await home(false)).element('#forgetProject').hidden).toBe(true);
  });

  it('asks first, saying the folder stays and the project comes back at its next run', async () => {
    const page = await home();
    page.element('#forgetProject').click();

    expect(page.element('#forgetConfirm').hidden).toBe(false);
    expect(page.element('#forgetConfirm p').textContent).toBe(
      'Oublier shop ? Cette action le fera sortir de la liste des projets, sans modifier le dossier du projet. Le projet réapparaîtra si vous lancez à nouveau ses tests d’intégration.',
    );
    expect(page.posted).toEqual([]);
  });

  it('forgets nothing when the question is declined', async () => {
    const page = await home();
    page.element('#forgetProject').click();
    page.element('#forgetNo').click();
    await page.settle();

    expect(page.element('#forgetConfirm').hidden).toBe(true);
    expect(page.posted).toEqual([]);
  });

  it('forgets the project once confirmed, and leaves for the server’s home', async () => {
    const page = await home();
    page.element('#forgetProject').click();
    page.element('#forgetYes').click();
    await page.settle();

    expect(page.posted).toEqual([{ address: '/__semantic-cucumber/projects/forget', id: 'shop' }]);
    expect(window.location.pathname).toBe('/');
  });

  it('keeps no button on the rail for a project still on disk', async () => {
    const page = await home();

    expect(page.document.querySelectorAll('.rail-forget')).toHaveLength(0);
  });
});
