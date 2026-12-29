// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { makingGestures } from '../actors/screen-actor';
import { FrontHumanActor } from '../../../src/runtime/actors/front-actors';
import type { Credentials } from '../../../src/runtime/actors/actor';
import { UI } from '../../../src/runtime/front/pages';
import { expectedRefusals, forgetRefusals, stoppingAtRefusal } from '../../../src/runtime/front/access-denied';

class Customer extends FrontHumanActor {
  override credentials(): Credentials {
    return { headers: { authorization: 'Bearer customer' } };
  }
}

// What the browser tells disabled, and what it does not: the rule the inventory reads too.
const CASES: readonly (readonly [string, boolean])[] = [
  ['<button id="target">Save</button>', false],
  ['<button id="target" disabled>Save</button>', true],
  ['<button id="target" disabled="false">Save</button>', true],
  ['<button id="target" aria-disabled="true">Save</button>', true],
  ['<button id="target" aria-disabled="false">Save</button>', false],
  ['<div id="target" role="button" aria-disabled="true">Next</div>', true],
  ['<div id="target" role="button" disabled>Next</div>', false],
  ['<a id="target" href="/news" disabled>News</a>', false],
];

const target = UI.by.css('#target');

// A button in a disabled fieldset, as a browser tells it: the page here does not compute it, and its property says enabled.
const inDisabledFieldset = { textContent: 'Save', disabled: false, matches: (selector: string) => selector === ':disabled', getAttribute: () => null } as unknown as Element;

/** A browser that runs each reading on the element of the page, as the real one does in the page. */
function pageBrowser(shown: () => Element = () => document.querySelector('#target') as Element) {
  const clicked: Adapters.SerializedLocator[] = [];
  const client = {
    async open() {},
    async navigate() {},
    async currentUrl() {
      return '/';
    },
    async readLocalStorage() {
      return {};
    },
    async snapshot(projection: { subject: string; data: string }) {
      const read = new Function(`return (${projection.data})`)() as (element: Element) => unknown;
      return { subject: projection.subject, items: [read(shown())] };
    },
    async isVisible() {
      return true;
    },
    async click(locator: Adapters.SerializedLocator) {
      clicked.push(locator);
    },
    async fill() {},
    async select() {},
    async close() {},
  } as unknown as Adapters.BrowserClient;
  useDrivers({ browser: Drivers.browser(client) });
  return { clicked: () => clicked };
}

const playing = (stepText: string, pattern: string) => stepText === pattern;

beforeEach(() => forgetRefusals(50));
afterEach(() => forgetDrivers());

describe('one rule of disablement', () => {
  it('reads a button enabled or not as the browser refuses it a click', () => {
    for (const [html, disabled] of CASES) {
      document.body.innerHTML = html;
      const reading = UI.components.button(target).data(document.querySelector('#target') as Element);

      expect([html, reading.enabled]).toEqual([html, !disabled]);
    }
  });

  it('stops a refusal on what the button reading tells disabled, and on nothing else', async () => {
    for (const [html, disabled] of CASES) {
      forgetRefusals(50);
      document.body.innerHTML = html;
      const browser = pageBrowser();
      expectedRefusals.declare('the customer cannot save', { form: 'disables', target });
      expectedRefusals.enter(['the customer cannot save'], playing);

      await stoppingAtRefusal(() => makingGestures(new Customer('customer', 'customer')).click(target))();

      expect([html, browser.clicked().length]).toEqual([html, disabled ? 0 : 1]);
    }
  });

  it('tells disabled a button its fieldset disables, by the reading and by a refusal', async () => {
    const browser = pageBrowser(() => inDisabledFieldset);
    expectedRefusals.declare('the customer cannot save', { form: 'disables', target });
    expectedRefusals.enter(['the customer cannot save'], playing);

    await stoppingAtRefusal(() => makingGestures(new Customer('customer', 'customer')).click(target))();

    expect(browser.clicked()).toEqual([]);
    expect(UI.components.button(target).data(inDisabledFieldset).enabled).toBe(false);
  });
});
