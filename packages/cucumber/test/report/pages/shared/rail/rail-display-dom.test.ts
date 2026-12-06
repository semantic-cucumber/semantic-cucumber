// @vitest-environment happy-dom
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectRail } from '../../../../../src/report/pages/shared/rail/project-rail';
import { RailScreen } from '../../../../../src/report/pages/shared/rail/RailScreen';
import { RAIL_DISPLAY_KEY, RAIL_RESTORE_SCRIPT, rememberedDisplay } from '../../../../../src/report/pages/shared/rail/rail-display';
import { pageContextOf } from '../../../../../src/report/shell/start/page-context';
import { takeOverScreens } from '../../../../../src/report/shell/start/take-over';

const translate = createTranslator(CATALOGS.en, 'en');
const projects = [
  { id: 'demo-shop-orders', name: '@demo-shop/orders', path: '/work/shop/orders', current: true, live: true },
  { id: 'demo-shop-catalog', name: '@demo-shop/catalog', path: '/work/shop/catalog', current: false, live: true },
];

const markupOf = (beside: 'report' | 'home') => projectRail(projects, translate, 'en', beside === 'report' ? { besideReport: true } : {});

/** The page as the browser reads it, the script the rail carries run before the page is drawn. */
function pageAsLoaded(beside: 'report' | 'home'): HTMLElement {
  document.body.innerHTML = markupOf(beside);
  new Function(RAIL_RESTORE_SCRIPT)();
  return document.querySelector<HTMLElement>('aside.rail')!;
}

function pageWithTheRail(beside: 'report' | 'home'): HTMLElement {
  const rail = pageAsLoaded(beside);
  takeOverScreens({ rail: RailScreen as never }, document, pageContextOf('en', translate as never));
  return rail;
}

const displayOf = (rail: HTMLElement) => rail.dataset.rail;
const menuOf = (rail: HTMLElement) => rail.querySelector<HTMLButtonElement>('#railMenu')!;

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  document.body.innerHTML = '';
});

describe('the rail beside the report of a project', () => {
  it('is hidden at first, as the server writes it, its menu button left to show it', () => {
    document.body.innerHTML = markupOf('report');
    expect(document.querySelector<HTMLElement>('aside.rail')!.dataset.rail).toBe('hidden');

    const rail = pageWithTheRail('report');
    expect(displayOf(rail)).toBe('hidden');
    expect(menuOf(rail).getAttribute('aria-expanded')).toBe('false');
    expect(menuOf(rail).title).toBe('Show the projects');
  });

  it('keeps its head whole, hidden or shown: the logo and the name of the library, then the menu button', () => {
    const rail = pageWithTheRail('report');
    const head = () => [rail.querySelector('.rail-brand')?.textContent, rail.querySelector('.rail-brand')?.nextElementSibling?.id];

    expect(head()).toEqual(['Semantic Cucumber', 'railMenu']);
    menuOf(rail).click();
    expect(head()).toEqual(['Semantic Cucumber', 'railMenu']);
  });
});

describe('the rail of a home', () => {
  it('is shown at first, its menu button there to hide it', () => {
    const rail = pageWithTheRail('home');

    expect(displayOf(rail)).toBe('shown');
    expect(menuOf(rail).getAttribute('aria-expanded')).toBe('true');
    expect(menuOf(rail).title).toBe('Hide the projects');
  });
});

describe('the reader choice', () => {
  it('turns the rail from shown to hidden and back at its menu button', () => {
    const rail = pageWithTheRail('home');

    menuOf(rail).click();
    expect(displayOf(rail)).toBe('hidden');
    menuOf(rail).click();
    expect(displayOf(rail)).toBe('shown');
  });

  it('holds on the next page of the same kind, already as the page is drawn', () => {
    menuOf(pageWithTheRail('report')).click();

    expect(displayOf(pageAsLoaded('report'))).toBe('shown');
    expect(displayOf(pageWithTheRail('report'))).toBe('shown');
  });

  it('is forgotten on a page of the other kind, and stays forgotten coming back', () => {
    menuOf(pageWithTheRail('report')).click();

    expect(displayOf(pageAsLoaded('home'))).toBe('shown');
    expect(displayOf(pageWithTheRail('home'))).toBe('shown');
    expect(sessionStorage.getItem(RAIL_DISPLAY_KEY)).toBeNull();
    expect(displayOf(pageWithTheRail('report'))).toBe('hidden');
  });

  it('turns through a view transition where the browser offers one, the rail still as it was until the change', async () => {
    const rail = pageWithTheRail('home');
    let change: (() => void) | undefined;
    Object.assign(document, {
      startViewTransition: (asked: () => void) => {
        change = asked;
      },
    });
    try {
      menuOf(rail).click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const asTheBrowserCapturesIt = displayOf(rail);
      change!();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(asTheBrowserCapturesIt).toBe('shown');
      expect(displayOf(rail)).toBe('hidden');
      expect(menuOf(rail).getAttribute('aria-expanded')).toBe('false');
    } finally {
      delete (document as { startViewTransition?: unknown }).startViewTransition;
    }
  });

  it('is kept for the tab alone', () => {
    menuOf(pageWithTheRail('home')).click();

    expect(sessionStorage.getItem(RAIL_DISPLAY_KEY)).toBe(rememberedDisplay('home', 'hidden'));
  });
});
