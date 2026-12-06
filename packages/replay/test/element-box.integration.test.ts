import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ELEMENT_BOX_SOURCE } from '../src/element-box';

type Box = { x: number; y: number; width: number; height: number };

// Laid out by a real browser: happy-dom has no layout, nor checkVisibility.
const PAGE = `<!doctype html><html><head><style>
  body { margin: 0; font: 16px/20px sans-serif; }
  .host { display: contents; }
  .block { display: block; width: 120px; height: 30px; }
  .tip { position: absolute; left: 0; top: 300px; width: 900px; height: 400px; }
</style></head><body>
  <div style="position: absolute; left: 10px; top: 10px; width: 600px">
    <span id="plain" class="block">plain</span>
    <app-row id="simple" class="host"><span class="block">a</span><span class="block">b</span></app-row>
    <app-row id="nested" class="host"><app-cell class="host"><span class="block">c</span></app-cell></app-row>
    <app-row id="fixed" class="host"><span class="block">d</span><div style="position: fixed; left: 700px; top: 600px; width: 100px; height: 50px">tip</div></app-row>
    <app-row id="closed" class="host"><span class="block">e</span><div class="tip" style="visibility: hidden">closed tip</div></app-row>
    <app-row id="transparent" class="host"><span class="block">f</span><div class="tip" style="opacity: 0">faded tip</div></app-row>
    <app-row id="open" class="host"><span class="block">g</span><div class="tip">open tip</div></app-row>
    <app-row id="reader" class="host"><span class="block">h</span><span style="position: absolute; left: -9999px">for screen readers</span></app-row>
    <app-row id="hidden" class="host" style="visibility: hidden">hidden text</app-row>
    <app-row id="revealed" class="host"><div style="visibility: hidden"><span class="block" style="visibility: visible">i</span></div></app-row>
    <app-row id="none" style="display: none"><span class="block">j</span></app-row>
  </div>
</body></html>`;

let browser: Browser;
let page: Page;

beforeAll(async () => {
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.setContent(PAGE);
});

afterAll(async () => {
  await browser.close();
});

const boxOf = (id: string): Promise<Box> =>
  page.evaluate(([source, selector]) => new Function(`return (${source})`)()(document.querySelector(selector)) as Box, [ELEMENT_BOX_SOURCE, `#${id}`] as const);

const boxOfChildren = (id: string, ...indexes: number[]): Promise<Box> =>
  page.evaluate(
    ([selector, wanted]) => {
      const boxes = wanted.map((index) => document.querySelectorAll(selector)[index]!.getBoundingClientRect());
      const x = Math.min(...boxes.map((box) => box.x));
      const y = Math.min(...boxes.map((box) => box.y));
      return { x, y, width: Math.max(...boxes.map((box) => box.right)) - x, height: Math.max(...boxes.map((box) => box.bottom)) - y };
    },
    [`#${id} .block`, indexes] as const,
  );

const EMPTY = { x: 0, y: 0, width: 0, height: 0 };

describe('the box an element shows, laid out by a browser', () => {
  it('is its own box when it draws one', async () => {
    expect((await boxOf('plain')).width).toBe(120);
  });

  it('is what the children of a host in display: contents draw, hosts nested in hosts', async () => {
    expect(await boxOf('simple')).toEqual(await boxOfChildren('simple', 0, 1));
    expect(await boxOf('nested')).toEqual(await boxOfChildren('nested', 0));
  });

  it('leaves out a fixed tooltip, a closed one, a transparent one, an open one and a label moved off screen', async () => {
    for (const id of ['fixed', 'closed', 'transparent', 'open', 'reader']) expect(await boxOf(id), id).toEqual(await boxOfChildren(id, 0));
  });

  it('reads a descendant made visible again inside a hidden child', async () => {
    expect(await boxOf('revealed')).toEqual(await boxOfChildren('revealed', 0));
  });

  it('keeps the empty box of a host that shows nothing, hidden or not displayed', async () => {
    expect(await boxOf('hidden')).toEqual(EMPTY);
    expect(await boxOf('none')).toEqual(EMPTY);
  });
});
