import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropdownReadingSource, locatedSelectReadingSource } from '../../../src/runtime/front/elements/choice/dropdown';

let browser: Browser;
let page: Page;

beforeAll(async () => {
  browser = await chromium.launch();
}, 30_000);

afterAll(async () => {
  await browser.close();
});

beforeEach(async () => {
  await page?.close();
  page = await browser.newPage();
});

const read = (multiple: boolean | 'either') =>
  page.locator('#target').evaluate((element, source) => (new Function(`return (${source})`)() as (element: Element) => unknown)(element), multiple === 'either' ? locatedSelectReadingSource() : dropdownReadingSource(multiple));

const TOPPINGS = `<label>Toppings <select id="target" multiple>
  <option value="cheese" selected>Cheese</option><option value="ham">Ham</option><option value="egg">Egg</option></select></label>`;

describe('a dropdown read in a browser', () => {
  it('is named by the label that wraps it, without its options', async () => {
    await page.setContent(TOPPINGS);

    expect(await read(true)).toMatchObject({ label: 'Toppings' });
  });

  it('reads exactly the options a selection of several leaves selected, and none after an empty one', async () => {
    await page.setContent(TOPPINGS);

    await page.locator('#target').selectOption(['ham', 'Egg']);
    expect(await read(true)).toMatchObject({ chosen: [{ value: 'ham', label: 'Ham' }, { value: 'egg', label: 'Egg' }] });

    await page.locator('#target').selectOption([]);
    expect(await read(true)).toMatchObject({ chosen: [] });
  });

  it('is disabled inside a disabled fieldset', async () => {
    await page.setContent('<fieldset disabled><select id="target"><option>One</option></select></fieldset>');

    expect(await read(false)).toMatchObject({ enabled: false });
  });
});

describe('what a locator given to choose designates', () => {
  it.each([
    ['a tab list', '<div id="target" role="tablist"><button role="tab">Returns</button></div>', 'this element is a tab list. Declare it with UI.components.tabs in a page.'],
    ['an ARIA radio group', '<div id="target" role="radiogroup"><div role="radio">S</div></div>', 'this element is a radio group. Declare it with UI.components.radioGroup in a page.'],
    ['a fieldset of radios', '<fieldset id="target"><label><input type="radio" name="plan"> Basic</label></fieldset>', 'this element is a radio group. Declare it with UI.components.radioGroup in a page.'],
    ['one radio', '<input id="target" type="radio">', 'this element is a radio button. Tick it with actor.check.'],
    ['one tab', '<button id="target" role="tab">Returns</button>', 'this element is a tab. Click it with actor.click, or declare its bar with UI.components.tabs in a page.'],
    ['the label of a radio', '<label id="target" for="basic">Basic</label><input id="basic" type="radio">', 'this element is a radio button. Tick it with actor.check.'],
    ['radios in a block of their own', '<div id="target"><label><input type="radio" name="plan"> Basic</label></div>', 'this element is a radio group. Declare it with UI.components.radioGroup in a page.'],
    ['the block around a select', '<div id="target"><input type="radio"><select><option>One</option></select></div>', 'this element holds a <select>. Name the <select> itself.'],
    ['a checkbox', '<input id="target" type="checkbox">', 'this element is a checkbox. Tick it with actor.check or actor.uncheck.'],
    ['a switch', '<button id="target" role="switch">Alerts</button>', 'this element is a checkbox. Tick it with actor.check or actor.uncheck.'],
    ['the field of a list of its own', '<input id="target" role="combobox">', "this element is a <input>. For a list of your own, declare UI.components.menu in a page, with { entry: 'option' } when its entries are options."],
    ['a text field', '<input id="target">', 'this element is a text field. Write in it with actor.fill.'],
    ['an option', '<select><option id="target">One</option></select>', 'this element is an <option>. Name its <select>.'],
    ['a menu entry', '<div id="target" role="menuitem">Delete</div>', 'this element is a menu entry. Click it with actor.click.'],
    ['a list of its own', '<div id="target" class="picker">France</div>', "this element is a <div>. For a list of your own, declare UI.components.menu in a page, with { entry: 'option' } when its entries are options."],
  ])('says what to write for %s', async (_nature, content, advice) => {
    await page.setContent(content);

    expect(await read('either')).toMatchObject({ unreadableChoices: `with a locator, choose needs a <select>, and ${advice}` });
  });

  it('offers the options of a select, and says whether it takes several', async () => {
    await page.setContent(TOPPINGS);

    expect(await read('either')).toMatchObject({ multiple: true, options: [{ value: 'cheese', label: 'Cheese' }, { value: 'ham', label: 'Ham' }, { value: 'egg', label: 'Egg' }] });
  });

  it('follows the label of a select to it', async () => {
    await page.setContent('<label id="target" for="size">Size</label><select id="size"><option value="s">Small</option></select>');

    expect(await read('either')).toMatchObject({ multiple: false, options: [{ value: 's', label: 'Small' }] });
  });
});
