import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CLICK_REACH_SOURCE } from '../../../src/runtime/front/elements/click-reach';

// Each case is checked against Playwright first: a control it can check is reached by itself, one it cannot is not.
let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
}, 30_000);

afterAll(async () => {
  await browser.close();
});

async function showing(markup: string): Promise<Page> {
  const page = await browser.newPage();
  await page.setContent(markup);
  return page;
}

const reachOf = (page: Page) => page.evaluate((source) => new Function(`return (${source})`)()(document.querySelector('#box')), CLICK_REACH_SOURCE);

async function playwrightChecks(page: Page): Promise<boolean> {
  return page
    .locator('#box')
    .check({ timeout: 1_000, trial: true })
    .then(() => true)
    .catch(() => false);
}

describe('how a click reaches a box', () => {
  it.each([
    ['a plain box', '<label><input id="box" type="checkbox"> Gift wrapping</label>'],
    ['a box laid unseen over its styled label', '<label style="position:relative;display:inline-block;width:40px;height:20px"><input id="box" type="checkbox" style="position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0"><span>Gift</span></label>'],
    ['a box below the fold, the driver scrolling to it', '<div style="height:3000px"></div><input id="box" type="checkbox" aria-label="Gift wrapping">'],
  ])('is the box itself for %s', async (_case, markup) => {
    const page = await showing(markup);

    expect(await playwrightChecks(page)).toBe(true);
    expect(await reachOf(page)).toEqual({ self: true });
    await page.close();
  });

  it('is the label beside it for a box clipped out of reach, as Bootstrap does', async () => {
    const page = await showing('<input id="box" type="checkbox" style="position:absolute;clip:rect(0,0,0,0);pointer-events:none"><label for="box">Gift wrapping</label>');

    expect(await playwrightChecks(page)).toBe(false);
    expect(await reachOf(page)).toEqual({ label: { for: 'box' } });
    await page.close();
  });

  it('is the label around it for a box of no size, by the id of the box it holds', async () => {
    const page = await showing('<label><input id="box" type="checkbox" style="position:absolute;opacity:0;width:0;height:0"> <span>Gift wrapping</span></label>');

    expect(await playwrightChecks(page)).toBe(false);
    expect(await reachOf(page)).toEqual({ label: { holds: 'box' } });
    await page.close();
  });

  it('is the label that shows, by its text, when a label only screen readers get comes first', async () => {
    const page = await showing(
      '<input id="box" type="checkbox" style="position:absolute;opacity:0;width:0;height:0">' +
        '<label for="box" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)">Wrap it</label><label for="box">Gift wrapping</label>',
    );

    expect(await reachOf(page)).toEqual({ label: { text: 'Gift wrapping' } });
    await page.close();
  });

  // The browser counts a label only screen readers get as on screen: by its for, the click would find two labels.
  it('is the label that shows, by its text, when a label only screen readers get comes after it', async () => {
    const page = await showing(
      '<input id="box" type="checkbox" style="position:absolute;opacity:0;width:0;height:0">' +
        '<label for="box">Gift wrapping</label><label for="box" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)">Wrap it</label>',
    );

    expect(await reachOf(page)).toEqual({ label: { text: 'Gift wrapping' } });
    await page.close();
  });

  it('is nothing for a hidden box no label shows, a track drawn beside it', async () => {
    const page = await showing('<input id="box" type="checkbox" aria-label="Alerts" style="position:absolute;opacity:0;width:0;height:0"><span class="track">◯</span>');

    expect(await playwrightChecks(page)).toBe(false);
    expect(await reachOf(page)).toEqual({ hidden: true });
    await page.close();
  });

  it('is nothing for a hidden box whose only label shows no text, an icon', async () => {
    const page = await showing('<label><input type="checkbox" aria-label="Alerts" style="position:absolute;opacity:0;width:0;height:0"><svg width="16" height="16"></svg></label>');

    expect(await page.evaluate((source) => new Function(`return (${source})`)()(document.querySelector('input')), CLICK_REACH_SOURCE)).toEqual({ hidden: true });
    await page.close();
  });

  // Covered for a moment, or by what the driver scrolls past: the driver waits and scrolls, as it always did.
  it.each([
    ['a header fixed over the page it scrolls', '<header style="position:fixed;top:0;left:0;right:0;height:60px;background:white;z-index:2">Shop</header><div style="height:2000px"></div><input id="box" type="checkbox" aria-label="Alerts"><div style="height:2000px"></div>'],
    ['an overlay the page removes', '<div id="spinner" style="position:fixed;inset:0;background:white"></div><input id="box" type="checkbox" aria-label="Alerts"><script>setTimeout(() => document.getElementById("spinner").remove(), 300)</script>'],
  ])('is the box itself under %s', async (_case, markup) => {
    const page = await showing(markup);

    expect(await reachOf(page)).toEqual({ self: true });
    expect(await playwrightChecks(page)).toBe(true);
    await page.close();
  });
});
