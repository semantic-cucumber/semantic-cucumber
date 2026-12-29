import { Window } from '../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { CiGuide } from '../../../../src/workspace/sharing/ci/ci-guide';
import { renderCiGuidePage, type CiGuidePage } from '../../../../src/report/pages/ci-guide/ci-guide-page';
import type { HubPanel } from '../../../../src/report/pages/shared/hub/hub-offer';
import { asServedAt } from '../../../entry-points/server/served-page-fixture';

let window: Window;

afterEach(async () => {
  await window.happyDOM.close();
});

const hub: HubPanel = { owner: { kind: 'application', name: 'demo-shop' }, name: 'demo-shop', view: { url: 'git@gitlab.com:team/ti-results.git', conflicting: false, missing: [] } };
const guide: CiGuide = {
  forge: 'gitlab', pages: true,
  results: { host: 'gitlab.com', path: 'team/ti-results' },
  repositories: [{ root: '/work/shop', name: 'team/shop', project: { host: 'gitlab.com', path: 'team/shop' }, projects: ['orders'], reports: ['orders/reports/'], state: { exists: true, publishes: false, outdated: false, reportsMissing: [], jobs: [] } }],
};
const withJobs: CiGuide = { ...guide, repositories: guide.repositories.map((repository) => ({ ...repository, state: { ...repository.state, jobs: ['steps-matched', 'ti:orders'] } })) };
const guidePage: CiGuidePage = { hub, guide, projects: [], back: '/applications/demo-shop/', currentApplication: 'demo-shop' };

const settle = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 10));
};

/** The page as the server serves it; `answers` stands for the server, by the address asked. */
async function open(page: CiGuidePage, answers: Record<string, { ok: boolean; body: unknown }> = {}, ticked: string[] = []): Promise<{ document: Document; sent: { address: string; body: unknown }[] }> {
  window = new Window({ url: 'http://localhost/applications/demo-shop/ci' });
  const sent: { address: string; body: unknown }[] = [];
  for (const id of ticked) window.localStorage.setItem(`semantic-cucumber.hubOffer.application:demo-shop.guide.${id}`, 'done');
  Object.assign(window, {
    fetch: (address: string, init: { body: string }) => {
      sent.push({ address, body: JSON.parse(init.body) });
      const answer = answers[address] ?? { ok: true, body: { news: 'none' } };
      return Promise.resolve({ ok: answer.ok, json: () => Promise.resolve(answer.body) });
    },
  });
  window.document.write(asServedAt(window.location.href, renderCiGuidePage(page, 'fr', new Date('2026-10-08T12:00:00Z'))));
  // Not waitUntilComplete: the page polls the repository's news for as long as it is open.
  await settle();
  return { document: window.document as unknown as Document, sent };
}


describe("the guide's own page", () => {
  it("shows the steps at once, with the way back to the application, the repository's line left to it", async () => {
    const { document } = await open(guidePage);

    expect(document.querySelectorAll('#guideBody [data-guide-step]')).toHaveLength(4);
    expect(document.getElementById('hubLine')).toBeNull();
    expect(document.getElementById('hubToDo')).toBeNull();
    expect(document.getElementById('hub')).not.toBeNull();
    expect(document.querySelector('.guide-back')?.getAttribute('href')).toBe('/applications/demo-shop/');
    expect(document.querySelector('h1')?.textContent).toBe('Alimenter demo-shop depuis la CI');
  });

  it('counts the steps done, those ticked on GitLab with those read from the files', async () => {
    const { document } = await open(guidePage, {}, ['allowlist']);

    expect(document.querySelector<HTMLInputElement>('[data-guide-tick=allowlist]')?.checked).toBe(true);
    expect(document.getElementById('guideCount')?.textContent).toBe('1 étape sur 4 faite');

    const push = document.querySelector('[data-guide-tick=push]') as HTMLInputElement;
    push.checked = true;
    push.dispatchEvent(new window.Event('change', { bubbles: true }) as unknown as Event);

    expect(document.getElementById('guideCount')?.textContent).toBe('2 étapes sur 4 faites');
    expect(window.localStorage.getItem('semantic-cucumber.hubOffer.application:demo-shop.guide.push')).toBe('done');
  });

  it("marks the diagram's badges as the steps are, and lights a step's badges while it is pointed at", async () => {
    const { document } = await open(guidePage, {}, ['allowlist']);

    expect(document.querySelector('[data-guide-badge=allowlist]')?.classList.contains('done')).toBe(true);
    expect(document.querySelector('[data-guide-badge=pipeline]')?.classList.contains('done')).toBe(false);

    document.querySelector('[data-guide-step=pipeline] h3')?.dispatchEvent(new window.MouseEvent('mouseover', { bubbles: true }) as unknown as Event);
    expect(Array.from(document.querySelectorAll('[data-guide-badge=pipeline]')).every((badge) => badge.classList.contains('lit'))).toBe(true);
  });

  it('writes the job in the pipeline, says so, and redraws the steps from the files', async () => {
    const redrawn = [{ id: 'pipeline', title: { key: 'hub.guide.wait.title' }, why: { key: 'hub.guide.wait.title' }, parts: [], done: true, tickable: false }];
    const { document, sent } = await open(guidePage, {
      '/__semantic-cucumber/hub/wire': { ok: true, body: { added: true, said: 'Ajouté à /work/shop/.gitlab-ci.yml' } },
      '/__semantic-cucumber/hub/guide': { ok: true, body: { supported: true, steps: redrawn } },
    });

    (document.querySelector('[data-guide-write]') as HTMLElement).click();
    await settle();

    expect(sent).toContainEqual({ address: '/__semantic-cucumber/hub/wire', body: { owner: { kind: 'application', name: 'demo-shop' }, root: '/work/shop' } });
    expect(document.getElementById('guideStatus')?.textContent).toBe('Ajouté à /work/shop/.gitlab-ci.yml');
    expect(document.getElementById('guideCount')?.textContent).toBe('1 étape sur 1 faite');
  });

  it('spins on the write button while the server writes, and gives it back when the server refuses', async () => {
    const { document } = await open(guidePage, { '/__semantic-cucumber/hub/wire': { ok: false, body: { said: 'Refusé' } } });
    const write = document.querySelector('[data-guide-write]') as HTMLButtonElement;

    write.click();
    expect(write.classList.contains('busy')).toBe(true);
    expect(write.disabled).toBe(true);
    await settle();

    expect(write.classList.contains('busy')).toBe(false);
    expect(write.disabled).toBe(false);
    expect(document.getElementById('guideStatus')?.textContent).toBe('Refusé');
  });

  it('reads the steps again when the tab comes back, ticks kept', async () => {
    const redrawn = [{ id: 'read', title: { key: 'hub.guide.wait.title' }, why: { key: 'hub.guide.wait.title' }, parts: [], done: false, tickable: true }];
    const { document, sent } = await open(guidePage, { '/__semantic-cucumber/hub/guide': { ok: true, body: { supported: true, steps: redrawn } } }, ['read']);

    document.dispatchEvent(new window.Event('visibilitychange') as unknown as Event);
    await settle();

    expect(sent.map((request) => request.address)).toContain('/__semantic-cucumber/hub/guide');
    expect(document.querySelector<HTMLInputElement>('[data-guide-tick=read]')?.checked).toBe(true);
    expect(document.querySelectorAll('#guideBody [data-guide-step]')).toHaveLength(1);
  });

  it("diagnoses a pasted log: the cause, the way back to its step, the step unticked and marked", async () => {
    const { document, sent } = await open(guidePage, {
      '/__semantic-cucumber/hub/diagnose': { ok: true, body: { diagnoses: [{ step: 'push', number: 3, said: 'Le push a été refusé.' }] } },
    }, ['push']);

    (document.getElementById('guideLog') as HTMLTextAreaElement).value = 'remote: You are not allowed to push code';
    (document.getElementById('guideDiagnose') as HTMLElement).click();
    await settle();

    expect(sent).toContainEqual({ address: '/__semantic-cucumber/hub/diagnose', body: { owner: { kind: 'application', name: 'demo-shop' }, log: 'remote: You are not allowed to push code' } });
    expect(document.querySelector('.guide-causes li p')?.textContent).toBe('Le push a été refusé.');
    expect(document.querySelector('.guide-causes a')?.getAttribute('href')).toBe('#guide-push');
    expect(document.querySelector('.guide-causes a')?.textContent).toBe("Revoir l'étape 3");
    expect(document.querySelector<HTMLInputElement>('[data-guide-tick=push]')?.checked).toBe(false);
    expect(document.querySelector('[data-guide-step=push]')?.classList.contains('flagged')).toBe(true);
  });

  it('lists every job that may fail, by repository, as GitLab names them', async () => {
    const { document } = await open({ ...guidePage, guide: withJobs });

    const groups = Array.from(document.querySelectorAll('.guide-trouble-group')).map((group) => ({
      repository: group.querySelector('span')?.textContent,
      jobs: Array.from(group.querySelectorAll('[data-trouble-job]')).map((job) => `${job.textContent}:${job.getAttribute('data-trouble-job')}`),
    }));
    expect(groups).toEqual([
      { repository: 'team/shop', jobs: ['steps-matched:other', 'ti:orders:other', 'semantic-cucumber-results:other', 'semantic-cucumber-pages:trigger'] },
      { repository: 'team/ti-results', jobs: ['pages:other'] },
    ]);
  });

  it("offers the trigger job's messages to click, since it has no log and its tooltip cannot be copied", async () => {
    const { document, sent } = await open(guidePage, {
      '/__semantic-cucumber/hub/diagnose': { ok: true, body: { diagnoses: [{ step: 'push', number: 3, said: 'Déclenchement refusé.' }] } },
    });

    (document.querySelector('[data-trouble-job=trigger]') as HTMLElement).click();
    expect(document.getElementById('troubleTrigger')?.hidden).toBe(false);
    expect(document.getElementById('troubleOther')?.hidden).toBe(true);
    (document.querySelector('[data-trouble-message*="create a downstream pipeline"]') as HTMLElement).click();
    await settle();

    expect(sent).toContainEqual({ address: '/__semantic-cucumber/hub/diagnose', body: { owner: { kind: 'application', name: 'demo-shop' }, log: 'downstream pipeline can not be created, Insufficient permissions to create a downstream pipeline' } });
    expect(document.querySelector('.guide-causes a')?.getAttribute('href')).toBe('#guide-push');
  });

  it('says so of a log no rule knows, and asks for one before sending nothing', async () => {
    const { document, sent } = await open(guidePage, { '/__semantic-cucumber/hub/diagnose': { ok: true, body: { diagnoses: [], said: 'Inconnu.' } } });

    (document.getElementById('guideDiagnose') as HTMLElement).click();
    await settle();
    expect(sent.map((request) => request.address)).not.toContain('/__semantic-cucumber/hub/diagnose');

    (document.getElementById('guideLog') as HTMLTextAreaElement).value = 'exit code 1';
    (document.getElementById('guideDiagnose') as HTMLElement).click();
    await settle();
    expect(document.getElementById('guideDiagnosis')?.textContent).toBe('Inconnu.');
  });

  it('shows nothing of its progress on a page no server answers, which cannot follow the steps', async () => {
    window = new Window({ url: 'file:///work/shop/ci.html' });
    window.document.write(asServedAt(window.location.href, renderCiGuidePage(guidePage, 'fr', new Date('2026-10-08T12:00:00Z'))));
    await settle();

    expect((window.document.getElementById('guideProgress') as unknown as HTMLElement).hidden).toBe(true);
  });

  it('says once the repository has news that the CI published, and offers to fetch them', async () => {
    window = new Window({ url: 'http://localhost/applications/demo-shop/ci' });
    // The page asks for news every twenty seconds: asked at once here.
    Object.assign(window, {
      fetch: (address: string) => Promise.resolve({ ok: true, json: () => Promise.resolve(address.endsWith('/news') ? { news: 'new' } : {}) }),
      setInterval: (asked: () => void) => {
        queueMicrotask(asked);
        return 1;
      },
    });
    window.document.write(asServedAt(window.location.href, renderCiGuidePage(guidePage, 'fr', new Date('2026-10-08T12:00:00Z'))));
    await settle();

    expect(window.document.getElementById('guideWait')?.textContent).toBe('La CI a publié : de nouveaux résultats sont sur le dépôt.');
    expect((window.document.getElementById('guideFetch') as unknown as HTMLElement).hidden).toBe(false);
    expect(window.document.querySelector('[data-guide-step=wait]')?.classList.contains('done')).toBe(true);
  });

  it("forgets the diagnosis when another job is chosen", async () => {
    const { document } = await open(guidePage, {
      '/__semantic-cucumber/hub/diagnose': { ok: true, body: { diagnoses: [{ step: 'push', number: 3, said: 'Déclenchement refusé.' }] } },
    });

    (document.querySelector('[data-trouble-job=trigger]') as HTMLElement).click();
    (document.querySelector('[data-trouble-message]') as HTMLElement).click();
    await settle();
    expect(document.getElementById('guideDiagnosis')?.textContent).toContain('Déclenchement refusé.');
    (document.querySelector('[data-trouble-job=other]') as HTMLElement).click();

    expect(document.getElementById('guideDiagnosis')?.textContent).toBe('');
  });

  it('says the guide wires GitLab and GitHub only, for another host', async () => {
    const { document } = await open({ ...guidePage, guide: undefined } as unknown as CiGuidePage);

    expect(document.getElementById('guideBody')?.textContent).toBe("Le guide ne sait brancher qu'un dépôt de résultats sur GitLab ou sur GitHub.");
    expect(document.getElementById('guideProgress')?.hidden).toBe(true);
  });
});
