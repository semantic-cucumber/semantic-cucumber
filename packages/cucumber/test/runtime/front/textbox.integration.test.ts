import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { textboxReadingSource } from '../../../src/runtime/front/elements/textbox';

// A real browser reports the type of a field in its own case, which happy-dom keeps as written.
let browser: Browser;
let page: Page;

beforeAll(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.setContent('<input id="upper" type="PASSWORD"><label id="wrapping">Password <input type="password"></label>');
  await page.locator('#upper').fill('S3cret!');
  await page.locator('#wrapping').fill('S3cret!');
}, 30_000);

afterAll(async () => {
  await browser.close();
});

const valueRead = (selector: string): Promise<string> =>
  page.evaluate(([source, css]) => (new Function(`return (${source})`)()(document.querySelector(css)) as { value: string }).value, [textboxReadingSource(undefined), selector] as const);

describe('a password field read in a browser', () => {
  it('reads as dots when its type is written in capitals', async () => {
    expect(await valueRead('#upper')).toBe('••••••••');
  });

  it('reads as dots once the field of the label is filled', async () => {
    expect(await valueRead('#wrapping input')).toBe('••••••••');
  });
});

// What the reading says of a field against what the browser's accessibility tree, a screen reader's source, says of it.
async function invalidAsReadAndAsTheBrowserSays(markup: string): Promise<{ readonly read: boolean; readonly browser: boolean }> {
  const fieldPage = await browser.newPage();
  await fieldPage.setContent(markup);
  const read = await fieldPage.evaluate(
    (source) => (new Function(`return (${source})`)()(document.querySelector('input')) as { invalid: boolean }).invalid,
    textboxReadingSource(undefined),
  );
  const session = await fieldPage.context().newCDPSession(fieldPage);
  const { nodes } = (await session.send('Accessibility.getFullAXTree')) as { nodes: { role?: { value?: string }; properties?: { name: string; value: { value: unknown } }[] }[] };
  const field = nodes.find((node) => node.role?.value === 'textbox');
  const browserSays = field?.properties?.find((property) => property.name === 'invalid')?.value.value;
  await fieldPage.close();
  return { read, browser: browserSays !== undefined && browserSays !== 'false' };
}

describe('a field marked in error read in a browser', () => {
  it.each(['spelling', 'grammar', 'TRUE', 'true', 'false', ''])('reads aria-invalid="%s" as the browser holds it', async (value) => {
    const { read, browser: browserSays } = await invalidAsReadAndAsTheBrowserSays(`<input aria-invalid="${value}">`);

    expect(read).toBe(browserSays);
  });
});
