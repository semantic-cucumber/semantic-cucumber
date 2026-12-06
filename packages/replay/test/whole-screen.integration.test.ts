import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { captureSourceOf, installSource, rrwebBundle } from '../src/page-agent';

const CART_PAGE = `<!doctype html><html><head></head><body>
  <header><a href="/">Demo shop</a><p>Free delivery from 50 €</p></header>
  <main><h1>Your cart</h1><button>Check out</button></main>
  <footer><a href="/contact">Contact us</a></footer>
</body></html>`;

let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
});

type Captured = { snapshot: unknown; interactives: { name: string; scopes?: Record<string, number> }[] };

// The scope of a page counts its actions: the image a replay shows is the whole screen all the same.
describe('a capture of a page shown in a scope', () => {
  it('keeps the whole screen in its image, what stands outside the scope included', async () => {
    const page = await browser.newPage();
    await page.setContent(CART_PAGE);
    await page.evaluate(`(${installSource(rrwebBundle())})()`);
    const capture = (await page.evaluate(`(${captureSourceOf({ scopes: ['main'] })})(null)`)) as Captured;
    await page.close();
    const image = JSON.stringify(capture.snapshot);

    expect([image.includes('Free delivery from 50 €'), image.includes('Your cart'), image.includes('Contact us')]).toEqual([true, true, true]);
    expect(capture.interactives.map(({ name, scopes }) => ({ name, scopes }))).toEqual([
      { name: 'Demo shop', scopes: {} },
      { name: 'Check out', scopes: { main: 1 } },
      { name: 'Contact us', scopes: {} },
    ]);
  });
});
