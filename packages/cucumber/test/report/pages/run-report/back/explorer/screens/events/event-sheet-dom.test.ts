import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import type { ReportModel } from '../../../../../../../../src/model/judgements/project/model';
import { renderFromModel } from '../../../../../../../../src/report/pages/run-report/document/render-report';
import { openPage, type OpenPage } from '../../../../../../screen-guards/page-reading';

// The sheet of a message, as the reader uses it: opened from its card, its scenarios picked, its Box lent, then closed.
process.env.TZ = 'UTC';

const here = path.dirname(fileURLToPath(import.meta.url));
const notifications = JSON.parse(
  fs.readFileSync(path.join(here, '../../../../../..', 'screen-guards', 'models', 'demo-shop-notifications.model.json'), 'utf8'),
) as ReportModel;
const unreceived = { id: 'NobodyListens', topic: 'nowhere', domain: 'nowhere', producer: 'nobody', scenarios: 0, useCases: [], covered: false };
const withUnreceived = { ...notifications, events: [...(notifications.events ?? []), unreceived] } as ReportModel;

let opened: OpenPage | undefined;
afterEach(async () => {
  await opened?.close();
  opened = undefined;
});

async function events(model: ReportModel = notifications): Promise<OpenPage> {
  opened = await openPage(renderFromModel(model, { locale: 'en' }));
  await click(opened, opened.document.querySelector<HTMLElement>('.tab[data-panel="p-search"]')!);
  await click(opened, opened.document.querySelector<HTMLElement>('#exploreSwitch [data-view="events"]')!);
  return opened;
}

const click = async (page: OpenPage, target: HTMLElement) => {
  target.click();
  await page.settle();
};
const card = (page: OpenPage, id: string) => page.document.querySelector<HTMLElement>(`#eventsList [data-event="${encodeURIComponent(id)}"]`)!;
const dialog = (page: OpenPage) => page.document.getElementById('eventDlg') as HTMLDialogElement;
const options = (page: OpenPage) => Array.from(page.document.querySelectorAll<HTMLOptionElement>('#eventScenario option')).map((option) => option.textContent);
const boxIn = (page: OpenPage, selector: string) => page.document.querySelector(`${selector} #usecaseBox`) !== null;

describe('the sheet of a message', () => {
  it('opens on its card, headed by its producer, its name and its topic, a scenario for each that receives it', async () => {
    const page = await events();

    await click(page, card(page, 'OrderShipped'));

    expect(dialog(page).open).toBe(true);
    expect([
      page.document.getElementById('eventDlgEyebrow')?.textContent,
      page.document.getElementById('eventDlgTitle')?.textContent,
      page.document.getElementById('eventDlgMeta')?.textContent,
    ]).toEqual(['Message · shipping', 'OrderShipped', `topic ${notifications.events!.find((event) => event.id === 'OrderShipped')!.topic}`]);
    expect(options(page).length).toBe(4);
    expect(boxIn(page, '#eventBox')).toBe(true);
  });

  it('draws another message anew over the one it showed', async () => {
    const page = await events();
    await click(page, card(page, 'OrderShipped'));
    dialog(page).close();

    await click(page, card(page, 'OrderDelivered'));

    expect([
      page.document.getElementById('eventDlgTitle')?.textContent,
      options(page).length,
      page.document.querySelectorAll('#eventDlgBody .event-checklist li').length,
    ]).toEqual(['OrderDelivered', 1, 1]);
  });

  it('opens again on its first scenario, whichever was picked before it closed', async () => {
    const page = await events();
    await click(page, card(page, 'OrderShipped'));
    const picker = page.document.getElementById('eventScenario') as HTMLSelectElement;
    picker.selectedIndex = 2;
    picker.dispatchEvent(new (page.document.defaultView as unknown as typeof globalThis).Event('change'));
    await page.settle();
    dialog(page).close();

    await click(page, card(page, 'OrderShipped'));

    expect((page.document.getElementById('eventScenario') as HTMLSelectElement).selectedIndex).toBe(0);
  });

  it('says when no scenario receives the message, and lends no Box', async () => {
    const page = await events(withUnreceived);

    await click(page, card(page, 'NobodyListens'));

    expect([
      page.document.querySelector('#eventDlgBody p.muted')?.textContent,
      page.document.getElementById('eventScenario'),
      boxIn(page, '#eventDlg'),
    ]).toEqual(['never received', null, false]);
  });

  it('leads from the scenario picked to its page, the sheet closed and the Box back in the explorer', async () => {
    const page = await events();
    await click(page, card(page, 'OrderShipped'));
    const picker = page.document.getElementById('eventScenario') as HTMLSelectElement;
    picker.selectedIndex = 2;
    picker.dispatchEvent(new (page.document.defaultView as unknown as typeof globalThis).Event('change'));
    await page.settle();
    const before = decodeURIComponent(page.document.location.hash);

    await click(page, page.document.getElementById('eventScenarioPage')!);

    expect(dialog(page).open).toBe(false);
    expect(page.document.getElementById('exploreScenario')?.hidden).toBe(false);
    expect(boxIn(page, '#exploreScenario')).toBe(true);
    expect(decodeURIComponent(page.document.location.hash)).not.toBe(before);
    expect(decodeURIComponent(page.document.location.hash)).toContain('scenario=');
  });

  it('closes from its cross and from its backdrop, giving the Box back each time', async () => {
    const page = await events();
    await click(page, card(page, 'OrderShipped'));
    await click(page, page.document.getElementById('eventDlgClose')!);
    const byCross = [dialog(page).open, boxIn(page, '#exploreScenario')];
    await click(page, card(page, 'OrderShipped'));

    await click(page, dialog(page));

    expect(byCross).toEqual([false, true]);
    expect([dialog(page).open, boxIn(page, '#exploreScenario')]).toEqual([false, true]);
  });

  it('tells its sheet to the guard', async () => {
    const page = await events();

    await click(page, card(page, 'OrderShipped'));

    expect(Object.keys((dialog(page) as HTMLDialogElement & { shownView?: object }).shownView ?? {})).toEqual([
      'eyebrow',
      'title',
      'meta',
      'figures',
      'useCases',
      'receivers',
      'empty',
    ]);
  });
});
