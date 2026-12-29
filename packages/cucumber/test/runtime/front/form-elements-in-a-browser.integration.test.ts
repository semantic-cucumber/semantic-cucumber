import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { textboxReadingSource } from '../../../src/runtime/front/elements/textbox';
import { CHECKBOX_READING_SOURCE, CHECKBOX_SHOWN_SOURCE } from '../../../src/runtime/front/elements/checkbox';
import { RADIO_GROUP_READING_SOURCE } from '../../../src/runtime/front/elements/radio-group';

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

const TARGET = "document.querySelector('#target')";
// The target of a component, reached through the open shadow root of its host.
const IN_SHADOW = "document.querySelector('#host').shadowRoot.querySelector('#target')";

/** The reading `source` gives of the element `find` reaches, once `html` is shown and `act` has played on it. */
async function readingOf<T>(source: string, html: string, options: { find?: string; act?: (page: Page) => Promise<void> } = {}): Promise<T> {
  await page.setContent(html);
  await options.act?.(page);
  return (await page.evaluate(([readSource, find]) => {
    const read = new Function(`return (${readSource})`)() as (element: Element) => unknown;
    const element = new Function(`return ${find}`)() as Element;
    return read(element);
  }, [source, options.find ?? TARGET] as const)) as T;
}

type CheckboxReading = { label: string; checked: boolean | 'mixed'; enabled: boolean };
type RadioGroupReading = { label: string; chosen: { value: string; label: string } | null; options: { value: string; label: string }[]; enabled: boolean };
type TextboxReading = { value: string; invalid: boolean; error: string | null; enabled: boolean; danglingLink?: { attribute: string; ids: string[] } };

/** That the browser itself, which computes accessible names by accname, gives this name to one element of this role. */
const browserNames = async (role: Parameters<Page['getByRole']>[0], name: string) => expect(await page.getByRole(role, { name, exact: true }).count()).toBe(1);

const checkbox = (html: string, options?: Parameters<typeof readingOf>[2]) => readingOf<CheckboxReading>(CHECKBOX_READING_SOURCE, html, options);
const radioGroup = (html: string, options?: Parameters<typeof readingOf>[2]) => readingOf<RadioGroupReading>(RADIO_GROUP_READING_SOURCE, html, options);
const textbox = (html: string, options?: Parameters<typeof readingOf>[2] & { error?: string }) =>
  readingOf<TextboxReading>(textboxReadingSource(options?.error), html, options);

describe('a checkbox read in a browser', () => {
  describe('its label', () => {
    it('is the text of a label tied by for, nested markup included', async () => {
      expect((await checkbox('<input id="target" type="checkbox"><label for="target">Gift <b>wrapping</b></label>')).label).toBe('Gift wrapping');
    });

    // accname 1.2, step 2B: the texts of the ids aria-labelledby lists are joined with a space, in its order.
    it('joins the texts of every id aria-labelledby lists, in that order', async () => {
      const reading = await checkbox('<span id="b">wrapping</span><span id="a">Gift</span><input id="target" type="checkbox" aria-labelledby="a b">');
      expect(reading.label).toBe('Gift wrapping');
    });

    // HTML-AAM: an input with several labels takes the text of each, in tree order.
    it('joins the texts of two labels of one checkbox', async () => {
      const reading = await checkbox('<label for="target">Gift</label><label>wrapping <input id="target" type="checkbox"></label>');
      expect(reading.label).toBe('Gift wrapping');
    });

    it('reads once a label that both wraps the checkbox and names it by for', async () => {
      expect((await checkbox('<label for="target"><input id="target" type="checkbox"> Gift wrapping</label>')).label).toBe('Gift wrapping');
    });

    it('is the text aria-labelledby points at inside the same open shadow root', async () => {
      const html = `<div id="host"></div><script>
        document.querySelector('#host').attachShadow({ mode: 'open' }).innerHTML = '<span id="a">Gift wrapping</span><input id="target" type="checkbox" aria-labelledby="a">';
      </script>`;
      expect((await checkbox(html, { find: IN_SHADOW })).label).toBe('Gift wrapping');
    });

    it('is the content of a switch named by what it shows', async () => {
      expect((await checkbox('<button id="target" role="switch" aria-checked="true"><span>Dark mode</span></button>')).label).toBe('Dark mode');
    });
  });

  describe('its state', () => {
    it('follows a native checkbox the user ticks', async () => {
      const reading = await checkbox('<label><input id="target" type="checkbox"> Gift wrapping</label>', { act: (p) => p.locator('#target').check() });
      expect(reading.checked).toBe(true);
    });

    it('follows a native checkbox the user unticks though its markup says checked', async () => {
      const reading = await checkbox('<label><input id="target" type="checkbox" checked> Gift wrapping</label>', { act: (p) => p.locator('#target').uncheck() });
      expect(reading.checked).toBe(false);
    });

    // ARIA in HTML forbids aria-checked on a native checkbox: its native state wins.
    it('ignores aria-checked on a native checkbox', async () => {
      expect((await checkbox('<input id="target" type="checkbox" aria-checked="true" aria-label="Gift wrapping">')).checked).toBe(false);
    });

    it('reads a native checkbox set indeterminate by script as mixed', async () => {
      const html = `<input id="target" type="checkbox" aria-label="Select all"><script>document.querySelector('#target').indeterminate = true;</script>`;
      expect((await checkbox(html)).checked).toBe('mixed');
    });

    it('reads role="checkbox" aria-checked="mixed" as mixed', async () => {
      expect((await checkbox('<div id="target" role="checkbox" aria-checked="mixed" tabindex="0">Select all</div>')).checked).toBe('mixed');
    });

    // WAI-ARIA 1.2, switch: "mixed" is not supported and is treated as "false".
    it('reads a switch whose aria-checked says mixed as off', async () => {
      expect((await checkbox('<div id="target" role="switch" aria-checked="mixed" tabindex="0">Wi-Fi</div>')).checked).toBe(false);
    });

    it('reads a native checkbox of role switch set indeterminate as off', async () => {
      const html = `<input id="target" type="checkbox" role="switch" aria-label="Wi-Fi"><script>document.querySelector('#target').indeterminate = true;</script>`;
      expect((await checkbox(html)).checked).toBe(false);
    });

    it('reads a role checkbox without aria-checked as unchecked', async () => {
      expect((await checkbox('<div id="target" role="checkbox" tabindex="0">Remember me</div>')).checked).toBe(false);
    });

    it('reads a component that hides its native input inside a styled label, by that input, once clicked', async () => {
      const html = `<style>.MuiRadio-root,.MuiCheckbox-root{position:relative;display:inline-flex;}.PrivateSwitchBase-input{position:absolute;opacity:0;width:100%;height:100%;top:0;left:0;margin:0;padding:0;z-index:1;}</style>
        <label class="MuiFormControlLabel-root"><span class="MuiCheckbox-root"><input id="target" class="PrivateSwitchBase-input" type="checkbox"><svg aria-hidden="true" width="16" height="16"></svg></span><span class="MuiTypography-root">Gift wrapping</span></label>`;
      const reading = await checkbox(html, { act: (p) => p.getByText('Gift wrapping').click() });
      expect(reading).toEqual({ label: 'Gift wrapping', checked: true, enabled: true });
    });
  });

  describe('whether it is shown', () => {
    const shown = (html: string) => readingOf<boolean>(CHECKBOX_SHOWN_SOURCE, html);
    const DRAWN = 'style="position:absolute;opacity:0;width:0;height:0"';

    it('is shown when the browser displays it', async () => {
      expect(await shown('<input id="target" type="checkbox" aria-label="Gift wrapping">')).toBe(true);
    });

    // The user sees and ticks the label the page draws, and only the input knows whether it is ticked.
    it('is shown when the page hides it behind a label that shows', async () => {
      expect(await shown(`<input id="target" type="checkbox" ${DRAWN}><label for="target">Gift wrapping</label>`)).toBe(true);
    });

    // What a click reaches is another question: a disabled box is on screen all the same.
    it('is shown when it is displayed and no click reaches it', async () => {
      expect(await shown('<input id="target" type="checkbox" aria-label="Gift wrapping" disabled style="pointer-events:none">')).toBe(true);
    });

    it('is shown behind a label that shows and holds nothing but a drawing', async () => {
      expect(await shown(`<label><input id="target" type="checkbox" aria-label="Gift wrapping" ${DRAWN}><span style="display:inline-block;width:2em;height:1em"></span></label>`)).toBe(true);
    });

    it('is not shown when neither it nor its label is displayed', async () => {
      expect(await shown(`<div hidden><input id="target" type="checkbox" ${DRAWN}><label for="target">Gift wrapping</label></div>`)).toBe(false);
    });

    it('is not shown when the page hides it and gives it no label', async () => {
      expect(await shown(`<input id="target" type="checkbox" aria-label="Gift wrapping" ${DRAWN}>`)).toBe(false);
    });
  });

  describe('whether it is enabled', () => {
    it('is disabled inside a disabled fieldset', async () => {
      expect((await checkbox('<fieldset disabled><label><input id="target" type="checkbox"> Gift wrapping</label></fieldset>')).enabled).toBe(false);
    });

    // HTML: the descendants of a disabled fieldset's first legend are not disabled.
    it('is enabled inside the first legend of a disabled fieldset', async () => {
      expect((await checkbox('<fieldset disabled><legend><label><input id="target" type="checkbox"> Select all</label></legend></fieldset>')).enabled).toBe(true);
    });

    it('is disabled when role="checkbox" carries aria-disabled="true", and not when a div carries disabled', async () => {
      expect((await checkbox('<div id="target" role="checkbox" aria-checked="false" aria-disabled="true">Gift</div>')).enabled).toBe(false);
      expect((await checkbox('<div id="target" role="checkbox" aria-checked="false" disabled>Gift</div>')).enabled).toBe(true);
    });
  });
});

describe('a radio group read in a browser', () => {
  describe('its radios', () => {
    it('take their name for value when they carry no value attribute, never the "on" of the browser', async () => {
      const reading = await radioGroup('<div id="target" role="radiogroup" aria-label="Delivery"><label><input type="radio" name="d"> Standard</label><label><input type="radio" name="d"> Express</label></div>');
      expect(reading.options).toEqual([{ value: 'Standard', label: 'Standard' }, { value: 'Express', label: 'Express' }]);
    });

    // The doc reads the value from the attribute: an attribute written empty is a value, not its absence.
    it('take the empty value an attribute gives them', async () => {
      const reading = await radioGroup('<div id="target" role="radiogroup" aria-label="Tip"><label><input type="radio" name="t" value=""> None</label><label><input type="radio" name="t" value="5"> 5 %</label></div>');
      expect(reading.options.map((option) => option.value)).toEqual(['', '5']);
    });

    it('follow the radio the user clicks, though another one is checked in the markup', async () => {
      const html = '<div id="target" role="radiogroup" aria-label="Delivery"><label><input type="radio" name="d" value="standard" checked> Standard</label><label><input type="radio" name="d" value="express"> Express</label></div>';
      const reading = await radioGroup(html, { act: (p) => p.getByLabel('Express').check() });
      expect(reading.chosen).toEqual({ value: 'express', label: 'Express' });
    });

    it('ignore aria-checked on a native radio, whose checked state wins', async () => {
      const reading = await radioGroup('<div id="target" role="radiogroup" aria-label="Delivery"><label><input type="radio" name="d" value="standard" aria-checked="true"> Standard</label></div>');
      expect(reading.chosen).toBeNull();
    });

    it('read the shape of a Material UI radio group: hidden inputs in styled labels, named by aria-labelledby', async () => {
      const html = `<style>.MuiRadio-root,.MuiCheckbox-root{position:relative;display:inline-flex;}.PrivateSwitchBase-input{position:absolute;opacity:0;width:100%;height:100%;top:0;left:0;margin:0;padding:0;z-index:1;}</style>
        <label id="delivery-label" class="MuiFormLabel-root">Delivery</label>
        <div id="target" role="radiogroup" aria-labelledby="delivery-label" class="MuiRadioGroup-root">
          <label class="MuiFormControlLabel-root"><span class="MuiRadio-root"><input class="PrivateSwitchBase-input" type="radio" name="delivery" value="standard"><span><svg aria-hidden="true" width="16" height="16"></svg></span></span><span class="MuiTypography-root">Standard</span></label>
          <label class="MuiFormControlLabel-root"><span class="MuiRadio-root"><input class="PrivateSwitchBase-input" type="radio" name="delivery" value="express"><span><svg aria-hidden="true" width="16" height="16"></svg></span></span><span class="MuiTypography-root">Express</span></label>
        </div>`;
      const reading = await radioGroup(html, { act: (p) => p.getByText('Express').click() });
      expect(reading).toEqual({
        label: 'Delivery',
        chosen: { value: 'express', label: 'Express' },
        options: [{ value: 'standard', label: 'Standard' }, { value: 'express', label: 'Express' }],
        enabled: true,
      });
    });

    it('read the shape of an Angular Material radio group: custom elements, inputs named by a label tied by for', async () => {
      const html = `<mat-radio-group id="target" role="radiogroup" aria-label="Delivery">
          <mat-radio-button><div class="mdc-form-field"><div class="mdc-radio"><input type="radio" id="r1" class="mdc-radio__native-control" name="d" value="standard"><div class="mdc-radio__background"></div></div><label class="mdc-label" for="r1">Standard</label></div></mat-radio-button>
          <mat-radio-button><div class="mdc-form-field"><div class="mdc-radio"><input type="radio" id="r2" class="mdc-radio__native-control" name="d" value="express" checked><div class="mdc-radio__background"></div></div><label class="mdc-label" for="r2">Express</label></div></mat-radio-button>
        </mat-radio-group>`;
      const reading = await radioGroup(html);
      expect(reading.label).toBe('Delivery');
      expect(reading.chosen).toEqual({ value: 'express', label: 'Express' });
      expect(reading.options).toHaveLength(2);
    });

    it('collapse the white space of their labels', async () => {
      const reading = await radioGroup('<div id="target" role="radiogroup" aria-label="Delivery"><label><input type="radio" name="d" value="x">\n   Express\n     delivery   </label></div>');
      expect(reading.options[0]?.label).toBe('Express delivery');
    });

    it('are named by aria-labelledby before their label element', async () => {
      const reading = await radioGroup('<span id="x">Express (24 h)</span><div id="target" role="radiogroup" aria-label="Delivery"><label><input type="radio" name="d" value="x" aria-labelledby="x"> Express</label></div>');
      expect(reading.options[0]?.label).toBe('Express (24 h)');
    });

    it('include those inside the open shadow root of a component of the group', async () => {
      const html = `<div id="target" role="radiogroup" aria-label="Delivery"><delivery-choice id="host"></delivery-choice></div><script>
        document.querySelector('#host').attachShadow({ mode: 'open' }).innerHTML =
          '<label><input type="radio" name="d" value="standard"> Standard</label><label><input type="radio" name="d" value="express" checked> Express</label>';
      </script>`;
      const reading = await radioGroup(html);
      expect(reading.options.map((option) => option.value)).toEqual(['standard', 'express']);
      expect(reading.chosen?.value).toBe('express');
    });

    it('are named by an aria-labelledby pointing inside their own shadow root', async () => {
      const html = `<div id="target" role="radiogroup" aria-label="Delivery"><delivery-choice id="host"></delivery-choice></div><script>
        document.querySelector('#host').attachShadow({ mode: 'open' }).innerHTML =
          '<span id="l">Express</span><input type="radio" name="d" value="express" aria-labelledby="l">';
      </script>`;
      expect((await radioGroup(html)).options[0]?.label).toBe('Express');
    });
  });

  describe('its name', () => {
    it('is the legend of a fieldset of role radiogroup, extra markup and white space of the legend included', async () => {
      const html = '<fieldset id="target" role="radiogroup"><legend>\n    Delivery <small>(required)</small>\n  </legend><label><input type="radio" name="d" value="x"> Express</label></fieldset>';
      expect((await radioGroup(html)).label).toBe('Delivery (required)');
    });

    it('is the legend of a fieldset without role, the group UI.by.role(\'group\') finds', async () => {
      expect((await radioGroup('<fieldset id="target"><legend>Delivery</legend><label><input type="radio" name="d" value="x"> Express</label></fieldset>')).label).toBe('Delivery');
    });

    it('joins the texts of every id aria-labelledby lists', async () => {
      const reading = await radioGroup('<h3 id="a">Delivery</h3><p id="b">options</p><div id="target" role="radiogroup" aria-labelledby="a b"><label><input type="radio" name="d" value="x"> Express</label></div>');
      expect(reading.label).toBe('Delivery options');
    });

    it('comes from aria-labelledby before the legend of its fieldset', async () => {
      const reading = await radioGroup('<h3 id="a">How should we ship?</h3><fieldset id="target" role="radiogroup" aria-labelledby="a"><legend>Delivery</legend><label><input type="radio" name="d" value="x"> Express</label></fieldset>');
      expect(reading.label).toBe('How should we ship?');
    });

    // accname 1.2, step 2I.
    it('is the title of a radiogroup that has nothing else to name it', async () => {
      const reading = await radioGroup('<div id="target" role="radiogroup" title="Delivery"><label><input type="radio" name="d" value="x"> Express</label></div>');
      await browserNames('radiogroup', 'Delivery');
      expect(reading.label).toBe('Delivery');
    });
  });

  describe('whether it is enabled', () => {
    it('stays enabled when only one of its radios is disabled', async () => {
      const reading = await radioGroup('<div id="target" role="radiogroup" aria-label="Delivery"><label><input type="radio" name="d" value="s"> Standard</label><label><input type="radio" name="d" value="x" disabled> Express</label></div>');
      expect(reading.enabled).toBe(true);
    });

    it('is disabled when every radio is disabled, by the attribute or by aria-disabled', async () => {
      const reading = await radioGroup('<div id="target" role="radiogroup" aria-label="Delivery"><label><input type="radio" name="d" value="s" disabled> Standard</label><span role="radio" aria-checked="false" aria-disabled="true">Express</span></div>');
      expect(reading.enabled).toBe(false);
    });

    it('is disabled when it is a disabled fieldset', async () => {
      expect((await radioGroup('<fieldset id="target" disabled role="radiogroup"><legend>Delivery</legend><label><input type="radio" name="d" value="s"> Standard</label></fieldset>')).enabled).toBe(false);
    });

    it('is disabled when a disabled fieldset around it disables its radios', async () => {
      expect((await radioGroup('<fieldset disabled><div id="target" role="radiogroup" aria-label="Delivery"><label><input type="radio" name="d" value="s"> Standard</label></div></fieldset>')).enabled).toBe(false);
    });

    it('is disabled when the group carries aria-disabled="true"', async () => {
      expect((await radioGroup('<div id="target" role="radiogroup" aria-label="Delivery" aria-disabled="true"><span role="radio" aria-checked="false">Standard</span></div>')).enabled).toBe(false);
    });

    it('is not disabled by a disabled attribute on a div of role radiogroup', async () => {
      expect((await radioGroup('<div id="target" role="radiogroup" aria-label="Delivery" disabled><label><input type="radio" name="d" value="s"> Standard</label></div>')).enabled).toBe(true);
    });
  });
});

describe('a textbox read in a browser', () => {
  describe('a password field', () => {
    it('reads empty while nothing is typed in it', async () => {
      expect((await textbox('<input id="target" type="password" aria-label="Password">')).value).toBe('');
    });

    it('reads as dots when its value comes from the markup or a script, not typing', async () => {
      expect((await textbox('<input id="target" type="password" value="hunter2">')).value).toBe('••••••••');
      const scripted = `<input id="target" type="password"><script>document.querySelector('#target').value = 'a much longer secret phrase';</script>`;
      expect((await textbox(scripted)).value).toBe('••••••••');
    });

    it('reads in clear once an eye button shows it as text', async () => {
      const html = `<input id="target" type="password" aria-label="Password"><button type="button" onclick="document.querySelector('#target').type = 'text'">Show</button>`;
      const reading = await textbox(html, { act: async (p) => { await p.locator('#target').fill('hunter2'); await p.getByText('Show').click(); } });
      expect(reading.value).toBe('hunter2');
    });

    it('reads as dots again once the eye button hides it', async () => {
      const html = `<input id="target" type="text" aria-label="Password"><button type="button" onclick="document.querySelector('#target').type = 'password'">Hide</button>`;
      const reading = await textbox(html, { act: async (p) => { await p.locator('#target').fill('hunter2'); await p.getByText('Hide').click(); } });
      expect(reading.value).toBe('••••••••');
    });

    it('still reads its error in clear', async () => {
      const reading = await textbox('<input id="target" type="password" value="x" aria-invalid="true" aria-errormessage="e"><p id="e">Too short</p>');
      expect(reading).toMatchObject({ value: '••••••••', invalid: true, error: 'Too short' });
    });
  });

  describe('whether it is invalid', () => {
    it('is not invalid for a required field left empty that no one touched', async () => {
      expect((await textbox('<form><input id="target" required aria-label="E-mail"></form>')).invalid).toBe(false);
    });

    it('is invalid once the user typed a value the field refuses and left it', async () => {
      const reading = await textbox('<form><input id="target" type="email" aria-label="E-mail"><button type="button">Next</button></form>', {
        act: async (p) => { await p.locator('#target').fill('not-an-email'); await p.locator('#target').blur(); },
      });
      expect(reading.invalid).toBe(true);
    });

    it('is invalid when it carries aria-invalid="true", whatever its native validity', async () => {
      expect((await textbox('<input id="target" value="ok" aria-invalid="true">')).invalid).toBe(true);
    });
  });

  describe('its error', () => {
    it('joins the texts of every id aria-errormessage lists', async () => {
      const reading = await textbox('<input id="target" aria-invalid="true" aria-errormessage="e1 e2"><p id="e1">Too short.</p><p id="e2">Use 8 characters.</p>');
      expect(reading.error).toBe('Too short. Use 8 characters.');
    });

    it('comes from aria-errormessage before aria-describedby', async () => {
      const reading = await textbox('<input id="target" aria-invalid="true" aria-errormessage="e" aria-describedby="h"><p id="h">8 characters at least</p><p id="e">Too short</p>');
      expect(reading.error).toBe('Too short');
    });

    it('joins the texts of every id aria-describedby lists, when the field is invalid', async () => {
      const reading = await textbox('<input id="target" aria-invalid="true" aria-describedby="h e"><p id="h">8 characters at least.</p><p id="e">Too short.</p>');
      expect(reading.error).toBe('8 characters at least. Too short.');
    });

    // WAI-ARIA 1.2, aria-errormessage: the message is only pertinent while the object is invalid.
    it('is null while the field is valid, though aria-errormessage points at a message', async () => {
      expect((await textbox('<input id="target" aria-errormessage="e"><p id="e">Too short</p>')).error).toBeNull();
    });

    it('is read from aria-describedby once the user made the field :user-invalid, with no aria-invalid', async () => {
      const reading = await textbox('<form><input id="target" type="email" aria-describedby="e"><p id="e">Enter an e-mail</p></form>', {
        act: async (p) => { await p.locator('#target').fill('nope'); await p.locator('#target').blur(); },
      });
      expect(reading).toMatchObject({ invalid: true, error: 'Enter an e-mail' });
    });

    it('is read in the open shadow root the field stands in', async () => {
      const html = `<div id="host"></div><script>
        document.querySelector('#host').attachShadow({ mode: 'open' }).innerHTML = '<input id="target" aria-invalid="true" aria-errormessage="e"><span id="e">Required</span>';
      </script>`;
      expect((await textbox(html, { find: IN_SHADOW })).error).toBe('Required');
    });

    it('is the text of the declared CSS locator when nothing links a message', async () => {
      expect((await textbox('<input id="target" aria-invalid="true"><p class="err">Unknown code</p>', { error: '.err' })).error).toBe('Unknown code');
    });

    it('is empty when the declared message is not in the page', async () => {
      expect((await textbox('<input id="target" aria-invalid="true">', { error: '.err' })).error).toBe('');
    });

    it('names the dangling link when aria-errormessage points at no element of the page', async () => {
      const reading = await textbox('<input id="target" aria-invalid="true" aria-errormessage="nope">');
      expect(reading.error).toBeNull();
      expect(reading.danglingLink?.attribute).toBe('aria-errormessage');
      expect(String(reading.danglingLink?.ids)).toContain('nope');
    });

    it('passes over an aria-errormessage pointing nowhere to the aria-describedby that does', async () => {
      const reading = await textbox('<input id="target" aria-invalid="true" aria-errormessage="nope" aria-describedby="e"><p id="e">Too short</p>');
      expect(reading.error).toBe('Too short');
      expect(reading.danglingLink).toBeUndefined();
    });
  });

  describe('its value and state', () => {
    it('reads what the user typed in a text area', async () => {
      expect((await textbox('<textarea id="target"></textarea>', { act: (p) => p.locator('#target').fill('Lovely mug') })).value).toBe('Lovely mug');
    });

    // The doc reads the textContent of an element without a value property.
    it('reads the text of a contenteditable element of role textbox', async () => {
      const reading = await textbox('<div id="target" role="textbox" contenteditable="true" aria-label="Comment"></div>', { act: (p) => p.locator('#target').fill('Lovely mug') });
      expect(reading.value).toBe('Lovely mug');
    });

    it('is disabled by a disabled fieldset around it, by disabled="false", and by aria-disabled="true"', async () => {
      expect((await textbox('<fieldset disabled><input id="target"></fieldset>')).enabled).toBe(false);
      expect((await textbox('<input id="target" disabled="false">')).enabled).toBe(false);
      expect((await textbox('<div id="target" role="textbox" contenteditable="true" aria-disabled="true"></div>')).enabled).toBe(false);
    });

    // HTML: readonly forbids editing but does not disable; :disabled does not match it.
    it('stays enabled when it is only read-only', async () => {
      expect((await textbox('<input id="target" readonly value="FR76">')).enabled).toBe(true);
    });
  });
});
