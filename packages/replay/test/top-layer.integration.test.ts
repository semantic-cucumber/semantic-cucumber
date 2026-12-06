import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { captureSourceOf, installSource, rrwebBundle } from '../src/page-agent';

type Box = { x: number; y: number; width: number; height: number };

// A page captured by a real browser, then rebuilt as the report rebuilds it: happy-dom knows neither the top layer
// nor popovers.
const MENU_PAGE = `<!doctype html><html><head><style>
  body { margin: 0; font: 16px/20px sans-serif; }
  #menu { padding: 0; border: 0; width: 200px; transition: width 2s; }
  @starting-style { #menu:popover-open { width: 50px; } }
  #add { display: block; width: 100%; height: 40px; }
</style></head><body>
  <table><tr><td>Desk lamp</td><td><button popovertarget="menu">…</button></td></tr></table>
  <div id="menu" popover><button id="add">Add to cart</button></div>
</body></html>`;

const DIALOG_PAGE = `<!doctype html><html><head></head><body>
  <div id="saved" popover="manual">Saved</div>
  <dialog id="confirm"><p>Remove this product?</p><div id="choices" popover>Choices</div></dialog>
</body></html>`;

// The menu placed by the CSS of its button, the one that opened it, and as wide as it: a link the rebuild loses.
const ANCHORED_PAGE = `<!doctype html><html><head><style>
  body { margin: 0; font: 16px/20px sans-serif; }
  #opener { position: absolute; left: 400px; top: 300px; width: 342px; height: 24px; }
  #menu { margin: 0; inset: auto; padding: 0; border: 0; position-area: bottom span-right; width: anchor-size(width); }
  #choose { display: block; width: 100%; }
</style></head><body>
  <button id="opener" popovertarget="menu">Sort by</button>
  <div id="menu" popover><button id="choose">Price, from the lowest to the highest one</button></div>
</body></html>`;

// The same menu fading in as it opens, a badge in it pulsing: captured as the click opened it, while both still play.
const ANCHORED_FADING_PAGE = ANCHORED_PAGE.replace(
  '</style>',
  `#menu { transition: opacity 0.6s, display 0.6s allow-discrete, overlay 0.6s allow-discrete; }
  @starting-style { #menu:popover-open { opacity: 0; } }
  @keyframes pulse { to { transform: scale(1.2); } }
  #badge { display: inline-block; animation: pulse 0.5s 10 alternate; }
</style>`,
).replace('</button></div>', '</button><span id="badge">new</span></div>');

// The same menu whose border changes colour and rounds as it opens: the browser names each side and corner apart.
const ANCHORED_RESTYLED_PAGE = ANCHORED_PAGE.replace(
  '</style>',
  `#menu { border: 2px solid; transition: border-color 0.6s; }
  @starting-style { #menu:popover-open { border-color: transparent; } }
  @keyframes round { from { border-radius: 0; } to { border-radius: 12px; } }
  #menu:popover-open { animation: round 0.6s; }
</style>`,
);

// A submenu laid out apart from the menu whose button opened it, and drawn over it.
const SUBMENU_PAGE = `<!doctype html><html><head><style>
  body { margin: 0; font: 16px/20px sans-serif; }
  #submenu { margin: 0; inset: auto; left: 160px; top: 80px; width: 160px; height: 60px; padding: 0; border: 0; }
  #menu { margin: 0; inset: auto; left: 100px; top: 40px; width: 200px; height: 200px; padding: 0; border: 0; }
  #share { width: 100%; height: 30px; }
</style></head><body>
  <div id="submenu" popover><button id="share">Share</button></div>
  <button id="opener" popovertarget="menu">…</button>
  <div id="menu" popover><button id="more" popovertarget="submenu">More</button></div>
</body></html>`;

// Two notices held open, the one opened last drawn over the other, though it comes first in the page.
const OVERLAP_PAGE = `<!doctype html><html><head><style>
  [popover] { margin: 0; inset: auto; left: 100px; top: 100px; width: 200px; height: 100px; padding: 0; border: 0; }
</style></head><body>
  <div id="upper" popover="manual">Saved</div>
  <div id="lower" popover="manual">Removed</div>
</body></html>`;

// A menu anchored on its button inside a modal dialog.
const MODAL_MENU_PAGE = `<!doctype html><html><head><style>
  #opener { width: 120px; }
  #menu { margin: 0; inset: auto; padding: 0; border: 0; position-area: bottom span-right; }
</style></head><body>
  <dialog id="confirm"><p>Remove this product?</p><button id="opener" popovertarget="menu">Why</button>
  <div id="menu" popover><button id="reason">Out of stock</button></div></dialog>
</body></html>`;

// A long list in a menu, scrolled to its last choices.
const SCROLLED_MENU_PAGE = `<!doctype html><html><head><style>
  #menu { margin: 0; inset: auto; left: 10px; top: 10px; padding: 0; border: 0; }
  #choices { height: 100px; overflow: auto; margin: 0; }
  #choices li { height: 40px; }
</style></head><body>
  <div id="menu" popover><ul id="choices" data-scrolled>${Array.from({ length: 30 }, (_, index) => `<li id="choice-${index}">Lamp ${index}</li>`).join('')}</ul></div>
</body></html>`;

function expectSameBox(shown: Box | null, captured: Box): void {
  expect(shown).not.toBeNull();
  for (const side of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(shown![side] - captured[side]), side).toBeLessThanOrEqual(1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
// The report's own rebuild, bundled as the report bundles it: the capture is only right if that rebuild shows it.
const REBUILD_MODULE = path.join(here, '../../cucumber/src/report/pages/run-report/back/explorer/screens/scenario/replay/rebuild-frame.ts');

let browser: Browser;
let rebuildScript: string;

beforeAll(async () => {
  browser = await chromium.launch();
  const bundled = await build({ entryPoints: [REBUILD_MODULE], bundle: true, write: false, format: 'iife', globalName: 'replayRebuild' });
  rebuildScript = bundled.outputFiles[0]!.text;
});

afterAll(async () => {
  await browser.close();
});

type Captured = { snapshot: unknown; nodeId?: number; box: Box };

/** The page as the run captured it, once `open` has opened what it shows on top, and where its target was drawn. */
async function captured(html: string, open: string, target: string): Promise<Captured> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.setContent(html);
  await page.evaluate(open);
  await page.evaluate(`(${installSource(rrwebBundle())})()`);
  const capture = (await page.evaluate(`(${captureSourceOf()})(document.querySelector('${target}'))`)) as { snapshot: unknown; target: { nodeId?: number } };
  const box = await page.evaluate((selector) => {
    const rect = document.querySelector(selector)!.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }, target);
  await page.close();
  return { snapshot: capture.snapshot, nodeId: capture.target.nodeId, box };
}

/** A report reading that capture: a control of its own holds the focus, the frame is rebuilt beside it. */
async function report(): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.setContent('<button id="reader">Next</button><div id="holder"></div>');
  await page.addScriptTag({ content: rrwebBundle() });
  await page.addScriptTag({ content: rebuildScript });
  await page.focus('#reader');
  return page;
}

type Rebuilt = { open: string[]; modal: string[]; target: Box | null; onTarget: boolean; scrolled: Record<string, number>; focused: string };

async function rebuilt(page: Page, capture: Captured): Promise<Rebuilt> {
  return page.evaluate(({ snapshot, nodeId }) => {
    const global = window as unknown as Record<string, any>;
    const rrweb = global['rrwebSnapshot'];
    const mirror = rrweb.createMirror();
    const frame = { viewport: { width: 1280, height: 720 }, scroll: { x: 0, y: 0 }, snapshot };
    const iframe = global['replayRebuild'].rebuildFrameInto(document.getElementById('holder'), frame, mirror, {
      rrweb,
      documentOf: (shown: { snapshot: unknown }) => shown.snapshot,
      title: 'replay',
    }) as HTMLIFrameElement;
    const shown = iframe.contentDocument!;
    const ids = (selector: string) => Array.from(shown.querySelectorAll(selector)).map((element) => element.id);
    const node = nodeId === undefined ? null : (mirror.getNode(nodeId) as Element | null);
    const box = node?.getBoundingClientRect();
    const onTop = box ? shown.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) : null;
    return {
      open: ids(':popover-open'),
      modal: ids(':modal'),
      target: box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null,
      onTarget: onTop !== null && node !== null && (onTop === node || node.contains(onTop)),
      scrolled: Object.fromEntries(Array.from(shown.querySelectorAll('[data-scrolled]')).map((element) => [element.id, element.scrollTop])),
      focused: document.activeElement?.id ?? '',
    };
  }, capture);
}

describe('a frame rebuilt for the replay', () => {
  it('shows the menu the gesture clicked in open, laid out as it settled, its target where it was', async () => {
    const capture = await captured(MENU_PAGE, `document.getElementById('menu').showPopover()`, '#add');
    const page = await report();

    const shown = await rebuilt(page, capture);

    expect(shown.open).toEqual(['menu']);
    expect(shown.target).toMatchObject({ width: 200, height: 40 });
  });

  it('shows a modal dialog as a modal, the menu open inside it and a popover held open beside it', async () => {
    const capture = await captured(
      DIALOG_PAGE,
      `document.getElementById('saved').showPopover(); document.getElementById('confirm').showModal(); document.getElementById('choices').showPopover()`,
      '#choices',
    );
    const page = await report();

    const shown = await rebuilt(page, capture);

    expect(shown.modal).toEqual(['confirm']);
    expect(shown.open).toEqual(['saved', 'choices']);
  });

  it('leaves the focus on the report, though a modal opened in the frame', async () => {
    const capture = await captured(DIALOG_PAGE, `document.getElementById('confirm').showModal()`, '#confirm');
    const page = await report();

    const shown = await rebuilt(page, capture);

    expect(shown.focused).toBe('reader');
  });

  it('shows a menu placed and sized by the CSS of the button that opened it where it was drawn', async () => {
    const capture = await captured(ANCHORED_PAGE, `document.getElementById('opener').click()`, '#choose');

    const shown = await rebuilt(await report(), capture);

    expectSameBox(shown.target, capture.box);
  });

  it('shows where it was drawn a menu placed by its button that was still fading in, a badge pulsing in it', async () => {
    const capture = await captured(ANCHORED_FADING_PAGE, `document.getElementById('opener').click()`, '#choose');

    const shown = await rebuilt(await report(), capture);

    expectSameBox(shown.target, capture.box);
  });

  it('shows where it was drawn a menu placed by its button whose border was still changing colour and rounding', async () => {
    const capture = await captured(ANCHORED_RESTYLED_PAGE, `document.getElementById('opener').click()`, '#choose');

    const shown = await rebuilt(await report(), capture);

    expectSameBox(shown.target, capture.box);
  });

  it('keeps a submenu open over the menu whose button opened it, though the page lays it apart', async () => {
    const capture = await captured(SUBMENU_PAGE, `document.getElementById('opener').click(); document.getElementById('more').click()`, '#share');

    const shown = await rebuilt(await report(), capture);

    expect(shown.open.sort()).toEqual(['menu', 'submenu']);
    expectSameBox(shown.target, capture.box);
    expect(shown.onTarget).toBe(true);
  });

  it('draws over the other the popover that was on top, whatever their order in the page', async () => {
    const capture = await captured(OVERLAP_PAGE, `document.getElementById('lower').showPopover(); document.getElementById('upper').showPopover()`, '#upper');

    const shown = await rebuilt(await report(), capture);

    expect(shown.onTarget).toBe(true);
  });

  it('shows a menu anchored inside a modal dialog where it was drawn, over the dialog', async () => {
    const capture = await captured(MODAL_MENU_PAGE, `document.getElementById('confirm').showModal(); document.getElementById('opener').click()`, '#reason');

    const shown = await rebuilt(await report(), capture);

    expect(shown.modal).toEqual(['confirm']);
    expectSameBox(shown.target, capture.box);
    expect(shown.onTarget).toBe(true);
  });

  it('shows a list in a menu scrolled as it was', async () => {
    const capture = await captured(SCROLLED_MENU_PAGE, `document.getElementById('menu').showPopover(); document.getElementById('choices').scrollTop = 600`, '#choice-20');

    const shown = await rebuilt(await report(), capture);

    expect(shown.scrolled).toEqual({ choices: 600 });
    expectSameBox(shown.target, capture.box);
  });
});
