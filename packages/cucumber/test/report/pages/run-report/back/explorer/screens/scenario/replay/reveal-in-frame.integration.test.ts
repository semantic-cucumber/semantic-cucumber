import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Scrolled by a real browser: happy-dom lays nothing out and scrolls nothing.
const REPLAYED_PAGE = `<!doctype html><html><head><style>
  body { margin: 0; font: 16px/20px sans-serif; }
  .table { height: 200px; overflow: auto; }
  .table .row { height: 60px; }
  #menu { margin: 0; inset: auto; left: 400px; top: 300px; width: 160px; padding: 0; border: 0; }
</style></head><body>
  <div class="table" id="orders">
    ${Array.from({ length: 12 }, (_, index) => `<div class="row" id="row-${index}">Lamp ${index} <button id="more-${index}">…</button></div>`).join('')}
    <div id="menu" popover><button id="add">Add to wishlist</button></div>
  </div>
  <div style="height: 1400px">Products</div>
  <button id="photo">Floor lamp</button>
</body></html>`;

const here = path.dirname(fileURLToPath(import.meta.url));
const MODULE = path.join(here, '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/replay/reveal-in-frame.ts');

let browser: Browser;
let script: string;

beforeAll(async () => {
  browser = await chromium.launch();
  script = (await build({ entryPoints: [MODULE], bundle: true, write: false, format: 'iife', globalName: 'reveal' })).outputFiles[0]!.text;
});

afterAll(async () => {
  await browser.close();
});

/** A report scrolled halfway down, the replayed page in a frame of it. */
async function report(): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.setContent(`<div style="height: 400px"></div><iframe id="frame" width="1000" height="500"></iframe><div style="height: 2000px"></div>`);
  await page.$eval('#frame', (frame, html) => {
    (frame as HTMLIFrameElement).srcdoc = html;
    return new Promise((loaded) => frame.addEventListener('load', loaded, { once: true }));
  }, REPLAYED_PAGE);
  await page.addScriptTag({ content: script });
  await page.evaluate(() => window.scrollTo(0, 300));
  return page;
}

type Revealed = { reportScroll: number; frameScroll: number; tableScroll: number; target: { top: number; bottom: number } };

function revealed(page: Page, selector: string, before = ''): Promise<Revealed> {
  return page.evaluate(
    ([target, prepare]) => {
      const frame = document.getElementById('frame') as HTMLIFrameElement;
      const shown = frame.contentDocument!;
      new Function('page', prepare)(shown);
      const node = shown.querySelector(target)!;
      (window as unknown as { reveal: { revealInFrame(node: Element, win: Window): void } }).reveal.revealInFrame(node, frame.contentWindow!);
      const box = node.getBoundingClientRect();
      return { reportScroll: window.scrollY, frameScroll: frame.contentWindow!.scrollY, tableScroll: shown.getElementById('orders')!.scrollTop, target: { top: box.top, bottom: box.bottom } };
    },
    [selector, before] as const,
  );
}

describe('an element brought into view in the replayed page', () => {
  it('is scrolled to within the page alone: the report around it stays where the reader left it', async () => {
    const shown = await revealed(await report(), '#photo');

    expect(shown.reportScroll).toBe(300);
    expect(shown.frameScroll).toBeGreaterThan(0);
    expect(shown.target.top).toBeGreaterThanOrEqual(0);
    expect(shown.target.bottom).toBeLessThanOrEqual(500);
  });

  it('is scrolled to in the list that clips it, then in the page', async () => {
    const shown = await revealed(await report(), '#more-11');

    expect(shown.tableScroll).toBeGreaterThan(0);
    expect(shown.target.top).toBeGreaterThanOrEqual(0);
    expect(shown.target.bottom).toBeLessThanOrEqual(500);
  });

  it('leaves the list under an open menu as it was: the menu is drawn over the page, not in the list', async () => {
    const shown = await revealed(await report(), '#add', `page.getElementById('menu').showPopover()`);

    expect(shown.tableScroll).toBe(0);
    expect(shown.frameScroll).toBe(0);
  });
});
