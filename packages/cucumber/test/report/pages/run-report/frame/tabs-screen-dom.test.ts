// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import { TabsScreen } from '../../../../../src/report/pages/run-report/frame/TabsScreen';
import type { PageNavigation, ReportAddress } from '../../../../../src/report/shell/navigation/page-link';
import { pageContextOf, type Translate } from '../../../../../src/report/shell/start/page-context';
import type { Screen } from '../../../../../src/report/shell/start/screen-root';
import { takeOverScreens } from '../../../../../src/report/shell/start/take-over';

const here = path.dirname(fileURLToPath(import.meta.url));
const modelOf = (name: string) => JSON.parse(fs.readFileSync(path.join(here, '../../..', `screen-guards/models/${name}.model.json`), 'utf8'));
const shipping = modelOf('demo-shop-shipping');
const storefront = modelOf('demo-shop-storefront');
const translate = createTranslator(CATALOGS.en, 'en') as Translate;

const PANELS = ['p-home', 'p-search', 'p-rights', 'p-front-home', 'p-front-uc', 'p-front-pages', 'p-front-el', 'p-front-scn'];
const PAGE = `<nav class="tabs" id="tabs" data-screen="tabs" data-screen-model>${PANELS.map(
  (panel, i) => `<button class="tab${i === 0 ? ' active' : ''}" data-panel="${panel}"${panel.startsWith('p-front') ? ' hidden' : ''}></button>`,
).join('')}</nav>${PANELS.map((panel, i) => `<section class="panel${i === 0 ? ' active' : ''}" id="${panel}"></section>`).join('')}`;

let recorded: boolean[] = [];
let missed: string[] = [];
let describeTabs: () => ReportAddress = () => ({});
let applyAddress: (address: ReportAddress) => void = () => undefined;

afterEach(() => {
  document.body.innerHTML = '';
});

function tabsOf(model: unknown, beforeTakeOver: () => void = () => undefined): void {
  recorded = [];
  missed = [];
  document.body.innerHTML = PAGE;
  beforeTakeOver();
  const navigation: PageNavigation = {
    describe: (describe) => (describeTabs = describe),
    onApply: (apply) => (applyAddress = apply),
    record: (push) => recorded.push(push),
    miss: (what) => missed.push(what),
  };
  takeOverScreens({ tabs: TabsScreen as Screen<never> }, document, pageContextOf('en', translate, {}, undefined, { navigation, commands: {} }), model);
}

const tabs = () =>
  Array.from(document.querySelectorAll<HTMLElement>('#tabs .tab'))
    .filter((tab) => !tab.hidden)
    .map((tab) => `${tab.dataset.panel}${tab.classList.contains('active') ? ' active' : ''} ${tab.textContent}`);
const activePanels = () => Array.from(document.querySelectorAll('.panel.active')).map((panel) => panel.id);
const click = (panel: string) => document.querySelector<HTMLElement>(`.tab[data-panel="${panel}"]`)!.click();

describe('the tabs of the report', () => {
  it("offers a back's tabs on a back corpus, its summary shown", () => {
    tabsOf(shipping);

    expect([tabs(), activePanels()]).toEqual([
      [`p-home active ${translate('tab.summary')}`, `p-search ${translate('tab.explorer')}`, `p-rights ${translate('tab.rights')}`],
      ['p-home'],
    ]);
  });

  it("offers a front's tabs on a front, its summary shown", () => {
    tabsOf(storefront);

    expect([tabs(), activePanels()]).toEqual([
      [
        `p-front-home active ${translate('tab.summary')}`,
        `p-front-uc ${translate('tab.useCases')}`,
        `p-front-pages ${translate('tab.pages')}`,
        `p-front-el ${translate('tab.elements')}`,
        `p-front-scn ${translate('tab.scenarios')}`,
      ],
      ['p-front-home'],
    ]);
  });

  it('shows the tab clicked and its panel alone, as a new entry of the history', () => {
    tabsOf(shipping);

    click('p-rights');

    expect([tabs().filter((tab) => tab.includes('active')).length, activePanels(), recorded]).toEqual([1, ['p-rights'], [true]]);
  });

  it('says the tab shown to the address', () => {
    tabsOf(storefront);

    click('p-front-el');

    expect(describeTabs()).toEqual({ tab: 'elements' });
  });

  it('shows the tab an address names, or the one it implies: the explorer for a scenario, the pages of a front for a page', () => {
    tabsOf(shipping);
    applyAddress({ tab: 'rights' });
    const named = activePanels();
    applyAddress({ scenario: 'shipping/delivery.feature:10' });
    const implied = activePanels();
    applyAddress({});
    const summary = activePanels();
    tabsOf(storefront);
    applyAddress({ page: '/cart' });

    expect([named, implied, summary, activePanels()]).toEqual([['p-rights'], ['p-search'], ['p-home'], ['p-front-pages']]);
  });

  it("says no tab when the tab shown is the other facet's, as a front's explorer opening a scenario shows the back's", () => {
    tabsOf(storefront);

    click('p-search');

    expect(describeTabs()).toEqual({});
  });

  it('says at once the tab an address showed, before the tabs are drawn again', () => {
    tabsOf(shipping);

    applyAddress({ tab: 'rights' });

    expect(describeTabs()).toEqual({ tab: 'rights' });
  });

  it('says it holds no tab an address names for the other facet', () => {
    tabsOf(storefront);

    applyAddress({ tab: 'rights' });

    expect([missed, activePanels()]).toEqual([['rights'], ['p-front-home']]);
  });

  it('keeps the listeners the page laid on its tabs before taking them over, its panel shown before they run', () => {
    const seen: string[][] = [];
    tabsOf(storefront, () => document.querySelector('.tab[data-panel="p-front-el"]')!.addEventListener('click', () => seen.push(activePanels())));

    click('p-front-el');

    expect(seen).toEqual([['p-front-el']]);
  });
});
