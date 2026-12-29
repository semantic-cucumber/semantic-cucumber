// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { UI, Kind, forgetDeclaredPages, locatorOf, type Selector } from '../../../src/runtime/front/pages';
import { forgetDeclaredSelectors } from '../../../src/runtime/front/elements/declared-containers';

const box = () => document.querySelector('#box') as Element;

function readFrom(html: string, checkbox = UI.components.checkbox(UI.by.css('#box'))) {
  document.body.innerHTML = html;
  return checkbox.data(box());
}

describe('a checkbox', () => {
  it('is found by its label, and a gesture reaches it there', () => {
    const giftWrap = UI.components.checkbox('Gift wrapping');

    expect(giftWrap.kind).toBe(Kind.CHECKBOX);
    expect(locatorOf(giftWrap)).toEqual({ kind: 'label', value: 'Gift wrapping' });
  });

  it('is found by a locator too, a switch named by its content among them', () => {
    expect(locatorOf(UI.components.checkbox(UI.by.role('switch', 'Dark mode')))).toEqual({ kind: 'role', role: 'switch', name: 'Dark mode' });
  });

  it('reads whether a native checkbox is ticked, its label, and that it is enabled', () => {
    expect(readFrom('<input id="box" type="checkbox" checked><label for="box"> Gift wrapping </label>')).toEqual({ label: 'Gift wrapping', checked: true, enabled: true });
    expect(readFrom('<label><input id="box" type="checkbox"> Gift wrapping</label>')).toEqual({ label: 'Gift wrapping', checked: false, enabled: true });
  });

  it('reads its label with the white space a template leaves collapsed', () => {
    expect(readFrom('<label>\n  <input id="box" type="checkbox">\n  Gift\n    wrapping\n</label>').label).toBe('Gift wrapping');
  });

  it('leaves an icon hidden from assistive technologies out of its label', () => {
    expect(readFrom('<label><input id="box" type="checkbox"> <span aria-hidden="true">🎁</span> Gift wrapping</label>').label).toBe('Gift wrapping');
  });

  it('is labelled by its title when nothing else names it', () => {
    expect(readFrom('<input id="box" type="checkbox" title="Gift wrapping">').label).toBe('Gift wrapping');
  });

  it('reads the state a native checkbox holds now, not the one its markup first gave', () => {
    document.body.innerHTML = '<input id="box" type="checkbox" checked aria-label="Gift wrapping">';
    (box() as HTMLInputElement).checked = false;

    expect(UI.components.checkbox(UI.by.css('#box')).data(box()).checked).toBe(false);
  });

  it('reads a native checkbox half ticked as mixed, neither checked nor unchecked', () => {
    document.body.innerHTML = '<input id="box" type="checkbox" aria-label="Every category">';
    (box() as HTMLInputElement).indeterminate = true;

    expect(UI.components.checkbox(UI.by.css('#box')).data(box()).checked).toBe('mixed');
  });

  it('reads a native checkbox by its own state, whatever aria-checked says', () => {
    expect(readFrom('<input id="box" type="checkbox" aria-checked="true" aria-label="Gift wrapping">').checked).toBe(false);
  });

  it('reads a checkbox role by its aria-checked, mixed included', () => {
    const html = (checked: string) => `<div id="box" role="checkbox" aria-checked="${checked}" tabindex="0">Every category</div>`;

    expect(readFrom(html('true'))).toEqual({ label: 'Every category', checked: true, enabled: true });
    expect(readFrom(html('false')).checked).toBe(false);
    expect(readFrom(html('mixed')).checked).toBe('mixed');
    expect(readFrom('<div id="box" role="checkbox">Every category</div>').checked).toBe(false);
  });

  it('reads a switch as on or off, a mixed switch as off, as ARIA reads it', () => {
    const html = (checked: string) => `<button id="box" role="switch" aria-checked="${checked}">Dark mode</button>`;

    expect(readFrom(html('true'))).toEqual({ label: 'Dark mode', checked: true, enabled: true });
    expect(readFrom(html('false')).checked).toBe(false);
    expect(readFrom(html('mixed')).checked).toBe(false);
  });

  it('takes its label from aria-labelledby, then aria-label, before a label element', () => {
    const html = '<span id="name">Wrap it</span><input id="box" type="checkbox" aria-labelledby="name"><label for="box">Gift wrapping</label>';

    expect(readFrom(html).label).toBe('Wrap it');
    expect(readFrom('<input id="box" type="checkbox" aria-label="Wrap it"><label for="box">Gift wrapping</label>').label).toBe('Wrap it');
  });

  it('looks up the ids of aria-labelledby inside the shadow root the box stands in, then in the document', () => {
    document.body.innerHTML = '<div id="host"></div><span id="name">Not this one</span><span id="page-only">Wrap it</span>';
    const shadow = document.querySelector('#host')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<span id="name">Gift wrapping</span><input id="box" type="checkbox" aria-labelledby="name"><input id="other" type="checkbox" aria-labelledby="page-only">';

    expect(UI.components.checkbox(UI.by.css('#box')).data(shadow.querySelector('#box')!).label).toBe('Gift wrapping');
    expect(UI.components.checkbox(UI.by.css('#other')).data(shadow.querySelector('#other')!).label).toBe('Wrap it');
  });

  it('reads a native radio by its own state, never mixed', () => {
    document.body.innerHTML = '<input id="box" type="radio" name="delivery" checked aria-label="Express">';
    expect(UI.components.checkbox(UI.by.css('#box')).data(box()).checked).toBe(true);
    (box() as HTMLInputElement).checked = false;
    (box() as HTMLInputElement).indeterminate = true;

    expect(UI.components.checkbox(UI.by.css('#box')).data(box()).checked).toBe(false);
  });

  it('reads a native switch half ticked as off, a switch having no mixed state', () => {
    document.body.innerHTML = '<input id="box" type="checkbox" role="switch" aria-label="Dark mode">';
    (box() as HTMLInputElement).indeterminate = true;

    expect(UI.components.checkbox(UI.by.css('#box')).data(box()).checked).toBe(false);
  });

  it('keeps the name it was given, by which a failed check names the box, and none when given a locator', () => {
    expect(UI.components.checkbox('Gift wrapping').name).toBe('Gift wrapping');
    expect(UI.components.checkbox(UI.by.role('switch', 'Dark mode')).name).toBeUndefined();
  });

  it('is disabled by the one rule of disablement', () => {
    expect(readFrom('<input id="box" type="checkbox" disabled>').enabled).toBe(false);
    expect(readFrom('<div id="box" role="switch" aria-checked="true" aria-disabled="true">Dark mode</div>').enabled).toBe(false);
  });
});

describe('a checkbox of a page the actor ticks', () => {
  afterEach(() => {
    forgetDrivers();
    forgetDeclaredPages();
    forgetDeclaredSelectors();
  });

  // happy-dom lays nothing out: a box that shows gets a box, one the page hides keeps none.
  function pageShowing(html: string) {
    document.body.innerHTML = html;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-hidden') ? new DOMRect(0, 0, 0, 0) : new DOMRect(0, 0, 10, 10);
    });
    const gestures: [string, Adapters.SerializedLocator, Adapters.SerializedLocator?][] = [];
    const client = {
      async open() {},
      async navigate() {},
      async currentUrl() {
        return '/';
      },
      async readLocalStorage() {
        return {};
      },
      async snapshot(projection: Adapters.DomProjection) {
        const read = new Function(`return (${projection.data})`)() as (element: Element) => unknown;
        return { subject: projection.subject, items: [read(document.querySelector('input[type="checkbox"]') as Element)] };
      },
      async isVisible() {
        return true;
      },
      async check(locator: Adapters.SerializedLocator) {
        gestures.push(['check', locator]);
      },
      async uncheck(locator: Adapters.SerializedLocator) {
        gestures.push(['uncheck', locator]);
      },
      async click(locator: Adapters.SerializedLocator, options: { actsOn?: Adapters.SerializedLocator } = {}) {
        gestures.push(['click', locator, options.actsOn]);
        const box = document.querySelector('input[type="checkbox"]') as HTMLInputElement;
        box.checked = !box.checked;
      },
      async close() {},
    } as unknown as Adapters.BrowserClient;
    useDrivers({ browser: Drivers.browser(client) });
    return { gestures: () => gestures };
  }

  async function customer() {
    const { screenActor } = await import('../actors/screen-actor');
    return screenActor();
  }

  const SETTINGS = (box: Selector) => UI.page({ route: '/settings', scope: UI.by.css('main'), access: 'public', description: 'The settings', elements: { box } });
  const ALERTS = { kind: 'label', value: 'Alerts' };
  const TRACK = UI.by.css('#track');

  it('is checked and unchecked where its label finds it, from the page handle', async () => {
    const page = pageShowing('<label><input type="checkbox"> Gift wrapping</label>');
    const CartPage = UI.page({ route: '/cart', scope: UI.by.css('main'), access: 'public', description: 'The cart', elements: { giftWrap: UI.components.checkbox('Gift wrapping') } });
    const actor = await customer();

    await actor.check(CartPage.giftWrap);
    await actor.uncheck(CartPage.giftWrap);

    expect(page.gestures()).toEqual([
      ['check', { kind: 'label', value: 'Gift wrapping' }],
      ['uncheck', { kind: 'label', value: 'Gift wrapping' }],
    ]);
  });

  it('is ticked through the track its page declares when the page hides it, the click acting on the box', async () => {
    const page = pageShowing('<input type="checkbox" aria-label="Alerts" data-hidden><span id="track">◯</span>');

    await (await customer()).check(SETTINGS(UI.components.checkbox('Alerts', { toggleWith: TRACK })).box);

    expect(page.gestures()).toEqual([['click', TRACK, ALERTS]]);
  });

  it('is left alone when the page hides it already in the state asked, its track toggling it', async () => {
    const page = pageShowing('<input type="checkbox" aria-label="Alerts" data-hidden checked><span id="track">◯</span>');

    await (await customer()).check(SETTINGS(UI.components.checkbox('Alerts', { toggleWith: TRACK })).box);

    expect(page.gestures()).toEqual([]);
  });

  it('is refused at once when the page hides it and nothing reaches it, saying what to declare', async () => {
    const page = pageShowing('<input type="checkbox" aria-label="Alerts" data-hidden><span id="track">◯</span>');

    await expect((await customer()).check(SETTINGS(UI.components.checkbox('Alerts')).box)).rejects.toThrow(
      'check "Alerts": the checkbox cannot be clicked, its input being hidden and no visible label carrying it. ' +
        "Declare what the user clicks with UI.components.checkbox('Alerts', { toggleWith: UI.by.… }).",
    );
    expect(page.gestures()).toEqual([]);
  });

  it('is refused at once when it is disabled, without any gesture', async () => {
    const page = pageShowing('<label><input type="checkbox" disabled> Alerts</label>');

    await expect((await customer()).uncheck(SETTINGS(UI.components.checkbox('Alerts')).box)).rejects.toThrow('uncheck "Alerts": the checkbox is disabled, so it cannot be unchecked.');
    expect(page.gestures()).toEqual([]);
  });
});
