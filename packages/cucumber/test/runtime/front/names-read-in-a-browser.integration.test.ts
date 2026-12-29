import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHECKBOX_READING_SOURCE } from '../../../src/runtime/front/elements/checkbox';
import { RADIO_GROUP_READING_SOURCE } from '../../../src/runtime/front/elements/radio-group';

// A name read by the library is the one the browser computes for assistive technologies, which Playwright's
// getByRole matches: each case first checks that Chromium gives that name, then that the reading agrees.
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

async function read<Reading>(page: Page, source: string, css: string): Promise<Reading> {
  return page.evaluate(([code, selector]) => new Function(`return (${code})`)()(document.querySelector(selector)), [source, css] as const) as Promise<Reading>;
}

async function browserNames(page: Page, role: 'checkbox' | 'radio' | 'radiogroup', name: string): Promise<boolean> {
  return (await page.getByRole(role, { name, exact: true }).count()) === 1;
}

describe('the label of a checkbox read in a browser', () => {
  it.each([
    ['a part hidden by CSS', '<label><input id="box" type="checkbox"> Gift <span style="display:none">(gift card)</span>wrapping</label>'],
    ['an icon hidden from assistive technologies', '<label><input id="box" type="checkbox"> <span aria-hidden="true">🎁</span> Gift wrapping</label>'],
    ['its title alone', '<input id="box" type="checkbox" title="Gift wrapping">'],
    ['the white space of a template', '<label>\n  <input id="box" type="checkbox">\n  Gift\n    wrapping\n</label>'],
    ['a line break', '<label><input id="box" type="checkbox">Gift<br>wrapping</label>'],
    ['a part shown as a badge', '<label><input id="box" type="checkbox">Gift<span style="display:inline-block">wrapping</span></label>'],
    ['a part shown as a block', '<label><input id="box" type="checkbox">Gift<small style="display:block">wrapping</small></label>'],
    ['a hidden element its aria-labelledby points at', '<input id="box" type="checkbox" aria-labelledby="name"><span id="name" style="display:none">Gift wrapping</span>'],
  ])('is the name the browser gives, with %s', async (_case, markup) => {
    const page = await showing(markup);

    expect(await browserNames(page, 'checkbox', 'Gift wrapping')).toBe(true);
    expect((await read<{ label: string }>(page, CHECKBOX_READING_SOURCE, '#box')).label).toBe('Gift wrapping');
    await page.close();
  });
});

describe('the names of a radio group read in a browser', () => {
  it('leave out an icon hidden from assistive technologies', async () => {
    const page = await showing(
      '<div id="group" role="radiogroup" aria-label="Your rating"><label><input type="radio" name="rating" value="4"><span aria-hidden="true">★★★★</span> 4 stars</label></div>',
    );

    expect(await browserNames(page, 'radio', '4 stars')).toBe(true);
    expect((await read<{ options: unknown[] }>(page, RADIO_GROUP_READING_SOURCE, '#group')).options).toEqual([{ value: '4', label: '4 stars' }]);
    await page.close();
  });

  it('are their titles when nothing else names them', async () => {
    const page = await showing('<div id="group" role="radiogroup" title="Delivery"><input type="radio" name="delivery" value="pickup" title="Pickup"></div>');

    expect(await browserNames(page, 'radiogroup', 'Delivery')).toBe(true);
    expect(await browserNames(page, 'radio', 'Pickup')).toBe(true);
    expect(await read(page, RADIO_GROUP_READING_SOURCE, '#group')).toMatchObject({ label: 'Delivery', options: [{ value: 'pickup', label: 'Pickup' }] });
    await page.close();
  });
});
