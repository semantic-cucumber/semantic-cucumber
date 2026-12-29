import { afterEach, describe, expect, it } from 'vitest';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { UI, Kind, elementOf, forgetDeclaredPages, locatorOf } from '../../../src/runtime/front/pages';
import { declaredTargets, forgetDeclaredSelectors } from '../../../src/runtime/front/elements/declared-containers';
import { gestureToAnswer } from '../../../src/runtime/front/element-gestures';

// A stand-in for the browser element: the readings run serialized in the page, not in Node.
function node(text: string, attributes: Record<string, string> = {}): Element {
  return { textContent: `  ${text}  `, getAttribute: (name: string) => attributes[name] ?? null, matches: () => false } as unknown as Element;
}

function recordingClient() {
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
    async snapshot(projection: { subject: string }) {
      return { subject: projection.subject, items: [] };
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
  return { client, clicked };
}

afterEach(() => {
  forgetDrivers();
  forgetDeclaredPages();
  forgetDeclaredSelectors();
});

describe('a button or a link declared among the elements of a page', () => {
  it('reads a button as its text and whether it is enabled, found by its role and name', () => {
    const button = UI.components.button('Check out');

    expect(button.kind).toBe(Kind.BUTTON);
    expect(button.select).toEqual({ kind: 'role', role: 'button', name: 'Check out' });
    expect(button.data(node('Check out'))).toEqual({ text: 'Check out', enabled: true });
    expect(button.data(node('Check out', { 'aria-disabled': 'true' }))).toEqual({ text: 'Check out', enabled: false });
  });

  it('reads a link as its text, the address it points to and whether it is disabled', () => {
    const link = UI.components.link(UI.by.testId('help'), { description: 'The help link' });

    expect(link.kind).toBe(Kind.LINK);
    expect(link.select).toEqual({ kind: 'testId', value: 'help' });
    expect(link.description).toBe('The help link');
    expect(link.data(node('Help', { href: '/help' }))).toEqual({ text: 'Help', href: '/help', enabled: true });
    expect(link.data(node('Nowhere'))).toEqual({ text: 'Nowhere', href: '', enabled: true });
  });

  it('keeps a button found by CSS among the targets the inventory compares, as a locator of the page was', () => {
    UI.page({ route: '/cart', scope: UI.by.css('main'), access: 'public', description: 'The cart', elements: { checkOut: UI.components.button(UI.by.css('.summary button.primary')) } });
    UI.page({ route: '/help', scope: UI.by.css('main'), access: 'public', description: 'Help', elements: { back: UI.by.css('a.back') } });

    expect(declaredTargets()).toEqual(['.summary button.primary', 'a.back']);
  });
});

describe('the locator a gesture is given', () => {
  const CartPage = UI.page({
    route: '/cart',
    scope: UI.by.css('main'),
    access: 'public',
    description: 'The cart',
    elements: { checkOut: UI.components.button('Check out'), lines: UI.components.list(UI.by.css('.lines li')), giftWrap: UI.by.label('Gift wrapping') },
  });

  it('is the locator itself, when given one', () => {
    const giftWrap = UI.by.label('Gift wrapping');

    expect(locatorOf(giftWrap)).toBe(giftWrap);
  });

  it('is what a component selects, given the element or its page handle', () => {
    useDrivers({ browser: Drivers.browser(recordingClient().client) });

    expect(locatorOf(UI.components.button('Pay'))).toEqual({ kind: 'role', role: 'button', name: 'Pay' });
    expect(locatorOf(CartPage.checkOut)).toEqual({ kind: 'role', role: 'button', name: 'Check out' });
    expect(locatorOf(CartPage.lines)).toEqual({ kind: 'css', value: '.lines li' });
  });

  it('is read from a page handle taken before any driver is plugged in, which reads nothing until then', () => {
    const handle = CartPage.checkOut;

    expect(elementOf(handle)?.kind).toBe(Kind.BUTTON);
    expect(locatorOf(handle)).toEqual({ kind: 'role', role: 'button', name: 'Check out' });
    expect(() => handle.since(null as never)).toThrow(/No "browser" driver injected/);
  });

  it('refuses what is neither an element nor a locator, rather than pass it to the driver', () => {
    expect(() => locatorOf({ kind: 'BUTTON' } as never)).toThrow('an element declared with UI.components.* or a locator UI.by.*');
    expect(() => locatorOf('Check out' as never)).toThrow('an element declared with UI.components.* or a locator UI.by.*');
  });

  it('clicks the button of the page handle the actor is given', async () => {
    const { client, clicked } = recordingClient();
    useDrivers({ browser: Drivers.browser(client) });
    const { screenActor } = await import('../actors/screen-actor');

    await screenActor('visitor').click(CartPage.checkOut);
    await screenActor('visitor').click(CartPage.giftWrap);

    expect(clicked).toEqual([{ kind: 'role', role: 'button', name: 'Check out' }, { kind: 'label', value: 'Gift wrapping' }]);
  });
});

describe('a button component given as the action of a dialog or of a list row', () => {
  it('locates the confirm action of a dialog by the button, never by the element itself', () => {
    const dialog = UI.components.dialog('Delete the task', { confirm: UI.components.button('Delete'), dismiss: UI.components.button(UI.by.testId('keep')) });

    expect(gestureToAnswer(dialog, 'confirm').target).toEqual({ kind: 'role', role: 'button', name: 'Delete', within: { kind: 'role', role: 'dialog', name: 'Delete the task' } });
    expect(gestureToAnswer(dialog, 'dismiss').target).toEqual({ kind: 'testId', value: 'keep', within: { kind: 'role', role: 'dialog', name: 'Delete the task' } });
  });

  it('locates the action of a row by the button', () => {
    const list = UI.components.list(UI.by.css('.accesses li'), { fields: { name: '.name' }, actions: { withdraw: UI.components.button('Withdraw'), open: UI.components.link(UI.by.css('a.open')) } });

    expect(list.rows.actions).toEqual({ withdraw: { kind: 'role', role: 'button', name: 'Withdraw' }, open: { kind: 'css', value: 'a.open' } });
  });
});
