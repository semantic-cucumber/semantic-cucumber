import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { DISABLED_SOURCE } from '../src/disablement';
import { IS_PASSWORD_SOURCE } from '../src/password-field';
import { INVENTORY_SOURCE } from '../src/action-inventory';

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
}, 30_000);
afterAll(async () => {
  await browser.close();
});

async function shown(html: string): Promise<Page> {
  const page = await browser.newPage();
  await page.setContent(html);
  return page;
}

/** Whether the rule tells disabled the element `#target` of `html`. */
async function disabled(html: string): Promise<boolean> {
  const page = await shown(html);
  const found = await page.evaluate((source) => (new Function(`return (${source})`)() as (element: Element) => boolean)(document.querySelector('#target')!), DISABLED_SOURCE);
  await page.close();
  return found;
}

/** The rule on `#target`, or else on the button of the open shadow root of `#host`. */
async function disabledIn(html: string): Promise<boolean> {
  const page = await shown(html);
  const found = await page.evaluate((source) => {
    const target = document.querySelector('#target') ?? document.querySelector('#host')!.shadowRoot!.querySelector('button')!;
    return (new Function(`return (${source})`)() as (element: Element) => boolean)(target);
  }, DISABLED_SOURCE);
  await page.close();
  return found;
}

async function isPassword(html: string): Promise<boolean> {
  const page = await shown(html);
  const found = await page.evaluate((source) => (new Function(`return (${source})`)() as (element: Element) => boolean)(document.querySelector('#target')!), IS_PASSWORD_SOURCE);
  await page.close();
  return found;
}

async function inventoryOf(html: string): Promise<Adapters.ReplayInteractive[]> {
  const page = await shown(html);
  const found = await page.evaluate(`(${INVENTORY_SOURCE})(document, () => true, () => ({}), null)`);
  await page.close();
  return found as Adapters.ReplayInteractive[];
}

const radiosOf = async (html: string) => (await inventoryOf(html)).filter((element) => element.role === 'radio');

describe('the disablement rule, in a browser', () => {
  // HTML: the disabled attribute disables a form control whatever its value; it means nothing on other elements.
  it.each([
    ['a button with the disabled attribute', '<button id="target" disabled>Save</button>', true],
    ['a button with disabled="false"', '<button id="target" disabled="false">Save</button>', true],
    ['an input with disabled=""', '<input id="target" disabled="">', true],
    ['a select with the disabled attribute', '<select id="target" disabled><option>A</option></select>', true],
    ['a div with the disabled attribute', '<div id="target" disabled>Save</div>', false],
    ['a span of role button with the disabled attribute', '<span id="target" role="button" tabindex="0" disabled>Save</span>', false],
    ['a link with the disabled attribute', '<a id="target" href="/next" disabled>Next</a>', false],
    ['a link inside a disabled fieldset, which is no form control', '<fieldset disabled><a id="target" href="/help">Help</a></fieldset>', false],
  ])('tells %s disabled: %s', async (_, html, expected) => {
    expect(await disabled(html)).toBe(expected);
  });

  it.each([
    ['a link with aria-disabled="true"', '<a id="target" href="/orders" aria-disabled="true">Orders</a>', true],
    ['a div of role button with aria-disabled="true"', '<div id="target" role="button" tabindex="0" aria-disabled="true">Next</div>', true],
    ['a button with aria-disabled="false"', '<button id="target" aria-disabled="false">Save</button>', false],
    ['a button with an empty aria-disabled', '<button id="target" aria-disabled="">Save</button>', false],
  ])('reads aria-disabled on %s', async (_, html, expected) => {
    expect(await disabled(html)).toBe(expected);
  });

  describe('a disabled fieldset', () => {
    it('disables the controls of a fieldset nested in it, even inside the inner first legend', async () => {
      // HTML: the exception is the first legend of the disabled fieldset only, not of a fieldset inside it.
      expect(await disabled('<fieldset disabled><legend>Order</legend><fieldset><legend><button id="target" type="button">Help</button></legend></fieldset></fieldset>')).toBe(true);
    });

    it('spares the controls of its first legend, nested deep in it', async () => {
      expect(await disabled('<fieldset disabled><legend><span><label>All <input id="target" type="checkbox"></label></span></legend><input></fieldset>')).toBe(false);
    });

    it('disables the controls of a second legend', async () => {
      expect(await disabled('<fieldset disabled><legend>Order</legend><legend><button id="target" type="button">Help</button></legend></fieldset>')).toBe(true);
    });

    it('disables the controls of a legend that is not its first child element', async () => {
      // HTML: the exempted legend is the fieldset's first legend element child; one inside a div is no legend of it.
      expect(await disabled('<fieldset disabled><div><legend><button id="target" type="button">Help</button></legend></div></fieldset>')).toBe(true);
    });
  });

  // WAI-ARIA 1.2, aria-disabled: "The state of being disabled applies to the current element and all focusable
  // descendant elements of the element on which the aria-disabled attribute is applied." Playwright reads it so before
  // refusing a gesture: the nearest ancestor that says true or false decides, whatever the case of its value.
  describe('aria-disabled on an ancestor', () => {
    it.each([
      ['a button inside a group', '<div role="group" aria-label="Payment" aria-disabled="true"><button id="target">Pay</button></div>'],
      ['a radio inside a radiogroup', '<div role="radiogroup" aria-label="Size" aria-disabled="true"><span id="target" role="radio" aria-checked="false" tabindex="0">S</span></div>'],
      ['a field deep inside a toolbar', '<div role="toolbar" aria-label="Edit" aria-disabled="true"><span><label>Find <input id="target"></label></span></div>'],
      ['a button whose group says TRUE in capitals', '<div role="group" aria-label="Payment" aria-disabled="TRUE"><button id="target">Pay</button></div>'],
      ['a component inside the open shadow root of a disabled host', `<div id="host" role="group" aria-label="Payment" aria-disabled="true"></div><script>
        document.querySelector('#host').attachShadow({ mode: 'open' }).innerHTML = '<button>Pay</button>';
      </script>`],
    ])('disables %s', async (_, html) => {
      expect(await disabledIn(html)).toBe(true);
    });

    it('is overridden by aria-disabled="false" on a nearer ancestor', async () => {
      expect(await disabled('<div role="group" aria-label="Payment" aria-disabled="true"><div role="group" aria-label="Card" aria-disabled="false"><button id="target">Pay</button></div></div>')).toBe(false);
    });

    it('disables nothing when it reads false or is empty', async () => {
      expect(await disabled('<div role="group" aria-label="Payment" aria-disabled="false"><button id="target">Pay</button></div>')).toBe(false);
      expect(await disabled('<div role="group" aria-label="Payment" aria-disabled=""><button id="target">Pay</button></div>')).toBe(false);
    });
  });

  it('reads aria-disabled="TRUE" on the element itself, whatever its case', async () => {
    expect(await disabled('<button id="target" aria-disabled="TRUE">Save</button>')).toBe(true);
    expect(await disabled('<button id="target" aria-disabled="True">Save</button>')).toBe(true);
  });

  it('tells disabled an option with the attribute, and one in a disabled optgroup', async () => {
    expect(await disabled('<select><option id="target" disabled>Express</option></select>')).toBe(true);
    expect(await disabled('<select><optgroup label="Fast" disabled><option id="target">Express</option></optgroup></select>')).toBe(true);
  });
});

describe('a password field, in a browser', () => {
  it('is a password field whatever the case its type is written in, and once its type is changed by script', async () => {
    expect(await isPassword('<input id="target" type="pAsSwOrD">')).toBe(true);
    expect(await isPassword(`<input id="target"><script>document.querySelector('#target').type = 'password';</script>`)).toBe(true);
  });

  it('is no longer one once an eye button shows it as text', async () => {
    expect(await isPassword(`<input id="target" type="password"><script>document.querySelector('#target').type = 'text';</script>`)).toBe(false);
  });
});

describe('the radios of the action inventory, in a browser', () => {
  describe('the container they stand in', () => {
    it('is the radiogroup named by aria-labelledby', async () => {
      const found = await radiosOf('<h3 id="d">Delivery</h3><div role="radiogroup" aria-labelledby="d"><label><input type="radio" name="d"> Standard</label></div>');
      expect(found.map((radio) => radio.container)).toEqual(['radiogroup « Delivery »']);
    });

    it('is the radiogroup named by every id its aria-labelledby lists', async () => {
      const found = await radiosOf('<h3 id="a">Delivery</h3><p id="b">options</p><div role="radiogroup" aria-labelledby="a b"><label><input type="radio" name="d"> Standard</label></div>');
      expect(found.map((radio) => radio.container)).toEqual(['radiogroup « Delivery options »']);
    });

    // accname 1.2, step 2A: a hidden node directly referenced by aria-labelledby still gives its text.
    it('is the radiogroup named by a hidden element aria-labelledby points at', async () => {
      const found = await radiosOf('<span id="d" hidden>Delivery</span><div role="radiogroup" aria-labelledby="d"><label><input type="radio" name="d"> Standard</label></div>');
      expect(found.map((radio) => radio.container)).toEqual(['radiogroup « Delivery »']);
    });

    it('is the radiogroup named by aria-labelledby before the legend of its fieldset', async () => {
      const found = await radiosOf('<h3 id="d">How should we ship?</h3><fieldset role="radiogroup" aria-labelledby="d"><legend>Delivery</legend><label><input type="radio" name="d"> Standard</label></fieldset>');
      expect(found.map((radio) => radio.container)).toEqual(['radiogroup « How should we ship? »']);
    });

    it('is the radiogroup named by aria-label before the legend of its fieldset', async () => {
      const found = await radiosOf('<fieldset role="radiogroup" aria-label="Shipping"><legend>Delivery</legend><label><input type="radio" name="d"> Standard</label></fieldset>');
      expect(found.map((radio) => radio.container)).toEqual(['radiogroup « Shipping »']);
    });

    it('is the radiogroup named by a legend holding extra markup and white space', async () => {
      const found = await radiosOf('<fieldset role="radiogroup"><legend>\n    Delivery <small>(required)</small>\n  </legend><label><input type="radio" name="d"> Standard</label></fieldset>');
      expect(found.map((radio) => radio.container)).toEqual(['radiogroup « Delivery (required) »']);
    });

    // accname 1.2, step 2I: with no other name, the title gives one.
    // The inventory still names an action by its own rendered text, which keeps aria-hidden content and ignores the
    // title: aligning it with the accessible name changes the names of the report and its references, a lot of its own.
    it.fails('is the radiogroup named by its title alone', async () => {
      const found = await radiosOf('<div role="radiogroup" title="Delivery"><label><input type="radio" name="d"> Standard</label></div>');
      expect(found.map((radio) => radio.container)).toEqual(['radiogroup « Delivery »']);
    });

    it('is the named dialog around an unnamed radiogroup', async () => {
      const found = await radiosOf('<div role="dialog" aria-label="Edit task"><fieldset role="radiogroup"><label><input type="radio" name="p"> Urgent</label></fieldset></div>');
      expect(found.map((radio) => radio.container)).toEqual(['dialog « Edit task »']);
    });

    it('is the named dialog around an unnamed native dialog-held radiogroup, for an ARIA radio too', async () => {
      const found = await radiosOf('<dialog open aria-labelledby="t"><h2 id="t">Edit task</h2><div role="radiogroup"><div role="radio" aria-checked="true" tabindex="0">Urgent</div></div></dialog>');
      expect(found.map((radio) => radio.container)).toEqual(['dialog « Edit task »']);
    });

    it('is the radiogroup of a Material UI shape, hidden inputs in styled labels', async () => {
      const found = await radiosOf(`<style>.MuiRadio-root,.MuiCheckbox-root{position:relative;display:inline-flex;}.PrivateSwitchBase-input{position:absolute;opacity:0;width:100%;height:100%;top:0;left:0;margin:0;padding:0;z-index:1;}</style>
        <label id="dl">Delivery</label><div role="radiogroup" aria-labelledby="dl">
        <label><span class="MuiRadio-root"><input class="PrivateSwitchBase-input" type="radio" name="d" value="standard"></span><span>Standard</span></label>
        <label><span class="MuiRadio-root"><input class="PrivateSwitchBase-input" type="radio" name="d" value="express"></span><span>Express</span></label></div>`);
      expect(found.map((radio) => [radio.name, radio.container])).toEqual([['Standard', 'radiogroup « Delivery »'], ['Express', 'radiogroup « Delivery »']]);
    });
  });

  describe('which radios are one action', () => {
    it('makes one action of the radios of a Material UI group', async () => {
      const found = await radiosOf(`<div role="radiogroup" aria-label="Delivery">
        <label><span><input type="radio" name="d" value="standard"></span><span>Standard</span></label>
        <label><span><input type="radio" name="d" value="express"></span><span>Express</span></label></div>`);
      expect(found[0]?.choiceOf).toBeDefined();
      expect(found[1]?.choiceOf).toBe(found[0]?.choiceOf);
    });

    it('makes one action of the radios of an Angular Material group, each in its own custom element', async () => {
      const found = await radiosOf(`<mat-radio-group role="radiogroup" aria-label="Delivery">
        <mat-radio-button><div class="mdc-form-field"><input type="radio" id="r1" name="d" value="standard"><label for="r1">Standard</label></div></mat-radio-button>
        <mat-radio-button><div class="mdc-form-field"><input type="radio" id="r2" name="d" value="express"><label for="r2">Express</label></div></mat-radio-button></mat-radio-group>`);
      expect(found[0]?.choiceOf).toBeDefined();
      expect(found[1]?.choiceOf).toBe(found[0]?.choiceOf);
    });

    // HTML: a radio button group is the radios of one name and one form owner.
    it('tells apart two groups of the same name in two forms', async () => {
      const found = await radiosOf(`<form aria-label="Billing"><label><input type="radio" name="country" value="fr"> France</label><label><input type="radio" name="country" value="be"> Belgium</label></form>
        <form aria-label="Shipping"><label><input type="radio" name="country" value="fr"> France</label><label><input type="radio" name="country" value="be"> Belgium</label></form>`);
      expect(found[1]?.choiceOf).toBe(found[0]?.choiceOf);
      expect(found[3]?.choiceOf).toBe(found[2]?.choiceOf);
      expect(found[2]?.choiceOf).not.toBe(found[0]?.choiceOf);
    });
  });

  describe('which radios are disabled', () => {
    it('tells disabled the radios of a disabled fieldset, and the ARIA radio carrying aria-disabled', async () => {
      const found = await radiosOf(`<fieldset disabled><legend>Delivery</legend><label><input type="radio" name="d"> Standard</label></fieldset>
        <div role="radiogroup" aria-label="Size"><span role="radio" aria-checked="false" aria-disabled="true">S</span><span role="radio" aria-checked="false" disabled>M</span></div>`);
      expect(found.map((radio) => [radio.name, radio.disabled])).toEqual([['Standard', true], ['S', true], ['M', undefined]]);
    });

    it('tells disabled only the disabled radio of an enabled group', async () => {
      const found = await radiosOf('<div role="radiogroup" aria-label="Delivery"><label><input type="radio" name="d"> Standard</label><label><input type="radio" name="d" disabled> Express</label></div>');
      expect(found.map((radio) => radio.disabled)).toEqual([undefined, true]);
    });

  });

  describe('the names it gives', () => {
    // accname 1.2, step 2A: aria-hidden content is not part of a name.
    // The inventory still names an action by its own rendered text, which keeps aria-hidden content and ignores the
    // title: aligning it with the accessible name changes the names of the report and its references, a lot of its own.
    it.fails('leaves an aria-hidden icon out of the name of a radio named by its label', async () => {
      const found = await radiosOf('<div role="radiogroup" aria-label="Rating"><label><input type="radio" name="r" value="4"><span aria-hidden="true">★★★★</span> 4 stars</label></div>');
      expect(found.map((radio) => radio.name)).toEqual(['4 stars']);
    });

    it('names a radio by its title alone', async () => {
      const found = await radiosOf('<div role="radiogroup" aria-label="Size"><input type="radio" name="s" title="Medium"></div>');
      expect(found.map((radio) => radio.name)).toEqual(['Medium']);
    });
  });
});
