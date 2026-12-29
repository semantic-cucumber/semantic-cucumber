// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { UI, Kind, elementOf, forgetDeclaredPages, registerDeclaredPages, usePages } from '../../../src/runtime/front/pages';
import { gestureToAnswer, gestureToDisclose, gesturesToChoose, missingTab } from '../../../src/runtime/front/element-gestures';

// A stand-in for the browser element: the readings run serialized in the page, not in Node.
function node(text: string, extra: Record<string, unknown> = {}): Element {
  return { textContent: `  ${text}  `, getAttribute: () => null, querySelector: () => null, classList: { contains: () => false }, ...extra } as unknown as Element;
}

function recordingClient() {
  let installed: readonly Adapters.DomProjection[] = [];
  const snapshots: Adapters.DomProjection[] = [];
  const client: Adapters.BrowserClient = {
    async open(journals) {
      installed = journals;
    },
    async navigate() {},
    async currentUrl() {
      return '/';
    },
    async readLocalStorage() {
      return {};
    },
    async snapshot(projection) {
      snapshots.push(projection);
      return { subject: projection.subject, items: [] };
    },
    async isVisible() {
      return true;
    },
    async click() {},
    async fill() {},
    async select() {},
    async close() {},
  };
  return { client, installed: () => installed, snapshots };
}

afterEach(() => {
  forgetDrivers();
  forgetDeclaredPages();
});

describe('UI.by', () => {
  it('takes the accessible name as a string, like the object form', () => {
    expect(UI.by.role('button', 'Confirm')).toEqual({ kind: 'role', role: 'button', name: 'Confirm' });
    expect(UI.by.role('button', { name: 'Confirm' })).toEqual(UI.by.role('button', 'Confirm'));
  });

  it('carries `exact` only to ask for a substring, exact being the default', () => {
    expect(UI.by.role('button', { name: 'Conf', exact: false })).toEqual({ kind: 'role', role: 'button', name: 'Conf', exact: false });
  });

  it('testId → { kind: testId, value }', () => {
    expect(UI.by.testId('confirm-dialog')).toEqual({ kind: 'testId', value: 'confirm-dialog' });
  });

  it('role → { kind: role, role, name } when an accessible name is given', () => {
    expect(UI.by.role('button', { name: 'Configure' })).toEqual({ kind: 'role', role: 'button', name: 'Configure' });
  });

  it('role without a name adds no name field', () => {
    expect(UI.by.role('dialog')).toEqual({ kind: 'role', role: 'dialog' });
  });

  it('label → { kind: label, value }', () => {
    expect(UI.by.label('Nouvelle valeur')).toEqual({ kind: 'label', value: 'Nouvelle valeur' });
    expect(UI.by.label('Password', { exact: true })).toEqual({ kind: 'label', value: 'Password', exact: true });
  });

  it('text → { kind: text, value }', () => {
    expect(UI.by.text('Confirmer')).toEqual({ kind: 'text', value: 'Confirmer' });
  });

  it('css → { kind: css, value }, the explicit CSS escape hatch', () => {
    expect(UI.by.css('#configure')).toEqual({ kind: 'css', value: '#configure' });
  });
});

describe('the factories of UI.components', () => {
  it('read a string as the displayed name, never as a selector', () => {
    expect(UI.components.button('.save').select).toEqual({ kind: 'role', role: 'button', name: '.save' });
    expect(UI.components.dialog('Nouvelle tâche').select).toEqual({ kind: 'role', role: 'dialog', name: 'Nouvelle tâche' });
    expect(UI.components.dropdown('Statut').select).toEqual({ kind: 'label', value: 'Statut' });
  });

  it('keep a locator as is', () => {
    expect(UI.components.link(UI.by.testId('home')).select).toEqual({ kind: 'testId', value: 'home' });
  });

  it('set the kind from the factory', () => {
    expect(
      [UI.components.toaster(UI.by.css('.toast')), UI.components.dialog('d'), UI.components.list(UI.by.css('li')), UI.components.table('t'), UI.components.alert('a'), UI.components.tooltip('t'),
        UI.components.section('s', () => ({})), UI.components.dropdown('d'), UI.components.tabs('t'), UI.components.menu('m'), UI.components.disclosure('p'), UI.components.button('b'), UI.components.link('l')].map((element) => element.kind),
    ).toEqual([Kind.TOASTER, Kind.DIALOG, Kind.LIST, Kind.TABLE, Kind.ALERT, Kind.TOOLTIP, Kind.SECTION, Kind.DROPDOWN, Kind.TABS, Kind.MENU, Kind.DISCLOSURE, Kind.BUTTON, Kind.LINK]);
  });

  it('read an element’s text by default, trimmed', () => {
    expect(UI.components.alert('Erreur').data(node('Chargement impossible'))).toEqual({ text: 'Chargement impossible' });
  });

  it('read a list’s `fields` as the text of their sub-elements', () => {
    const row = node('', { querySelector: (css: string) => (css === '.title' ? node('Écrire') : null) });
    expect(UI.components.list(UI.by.css('li'), { fields: { title: '.title', status: '.status' } }).data(row)).toEqual({ title: 'Écrire', status: '' });
  });

  it('read `fields` on any reading factory, a section included', () => {
    const notice = node('', { querySelector: (css: string) => (css === 'h2' ? node('Accès refusé') : null) });
    expect(UI.components.alert(UI.by.testId('forbidden'), { fields: { heading: 'h2' } }).data(notice)).toEqual({ heading: 'Accès refusé' });
    expect(UI.components.section(UI.by.testId('home'), { fields: { heading: 'h2' }, description: 'Accueil' }).data(notice)).toEqual({ heading: 'Accès refusé' });
  });

  it('read a section as its text when nothing else is said', () => {
    expect(UI.components.section(UI.by.css('.preferences-panel')).data(node('Préférences'))).toEqual({ text: 'Préférences' });
    expect(UI.components.section(UI.by.css('.p'), { description: 'Le panneau' }).description).toBe('Le panneau');
  });

  it('let a supplied reading replace the default one', () => {
    expect(UI.components.alert('a', { data: () => ({ custom: true }) }).data(node('x'))).toEqual({ custom: true });
  });

  it('read a dialog by its visible title before its aria-label', () => {
    const dialog = node('', { getAttribute: () => 'New task', querySelector: () => node('Nouvelle tâche') });
    expect(UI.components.dialog(UI.by.role('dialog')).data(dialog)).toEqual({ heading: 'Nouvelle tâche' });
  });

  it('read a dialog by its title', () => {
    const dialog = node('', { querySelector: () => node('Nouvelle tâche') });
    expect(UI.components.dialog(UI.by.role('dialog')).data(dialog)).toEqual({ heading: 'Nouvelle tâche' });
  });

  it('refuse a journal toaster located by a role or a label', () => {
    expect(() => UI.components.toaster(UI.by.role('status'))).toThrow(/UI\.by\.css/);
    expect(() => UI.components.toaster(UI.by.label('Messages'))).toThrow(/UI\.by\.css/);
    expect(UI.components.toaster(UI.by.role('status'), { read: 'state' }).read).toBe('state');
  });

  it('observe a journal located by test id as the CSS of its attribute', () => {
    expect(UI.components.toaster(UI.by.testId('toasts')).select).toEqual(UI.components.toaster(UI.by.css('[data-testid="toasts"]')).select);
  });

  it('look for a dialog’s actions inside the dialog', () => {
    const dialog = UI.components.dialog(UI.by.role('dialog'), { confirm: 'Confirm' });
    expect(dialog.gestures?.confirm).toEqual({ kind: 'role', role: 'button', name: 'Confirm', within: { kind: 'role', role: 'dialog' } });
  });

  it('read a disclosure by its trigger’s aria-expanded', () => {
    const trigger = (state: string | null) => node('', { getAttribute: (name: string) => (name === 'aria-expanded' ? state : null) });
    const panel = UI.components.disclosure('Récapitulatif');
    expect(panel.select).toEqual({ kind: 'role', role: 'button', name: 'Récapitulatif' });
    expect([panel.data(trigger('true')), panel.data(trigger('false')), panel.data(trigger(null))]).toEqual([
      { expanded: true },
      { expanded: false },
      { expanded: null },
    ]);
  });

  it('read a disclosure without aria-expanded by the height of the content it shows', () => {
    const heights: Record<string, number> = { '.open': 120, '.closed': 0 };
    const previous = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      querySelector: (css: string) => (css in heights ? { getBoundingClientRect: () => ({ width: 300, height: heights[css] }) } : null),
    };
    try {
      expect(UI.components.disclosure(UI.by.css('header'), { content: UI.by.css('.open') }).data(node(''))).toEqual({ expanded: true });
      expect(UI.components.disclosure(UI.by.css('header'), { content: UI.by.css('.closed') }).data(node(''))).toEqual({ expanded: false });
      expect(UI.components.disclosure(UI.by.css('header'), { content: UI.by.css('.absent') }).data(node(''))).toEqual({ expanded: false });
    } finally {
      (globalThis as { document?: unknown }).document = previous;
    }
  });

  it('refuse disclosure content not located by CSS', () => {
    expect(() => UI.components.disclosure('Récapitulatif', { content: UI.by.testId('summary') })).toThrow(/UI\.by\.css/);
  });

  it('read the tabs of a link bar when asked', () => {
    expect(UI.components.tabs(UI.by.css('nav'), { tab: 'link' }).items).toBe('a[href], [role="link"]');
    expect(UI.components.tabs('Sections').items).toBe('[role="tab"]');
  });

  it('reads each tab by its label and whether it is the one selected', () => {
    const tab = document.createElement('button');
    tab.setAttribute('aria-selected', 'true');
    tab.textContent = ' History ';

    expect(UI.components.tabs('Sections').data(tab)).toEqual({ label: 'History', selected: true });
  });
});

describe('UI.components.element, a block without an ARIA pattern', () => {
  it('is found by its locator and read as its text', () => {
    const total = UI.components.element(UI.by.testId('cart-total'));

    expect(total.kind).toBe(Kind.ELEMENT);
    expect(total.select).toEqual({ kind: 'testId', value: 'cart-total' });
    expect(total.data(node('€42.00'))).toEqual({ text: '€42.00' });
  });

  it('reads fields, or a reading of its own', () => {
    const block = node('', { querySelector: (css: string) => (css === '.amount' ? node('€42.00') : null) });

    expect(UI.components.element(UI.by.testId('cart-total'), { fields: { amount: '.amount' }, description: 'The total' }).data(block)).toEqual({ amount: '€42.00' });
    expect(UI.components.element(UI.by.css('.visual'), () => ({ photo: true })).data(block)).toEqual({ photo: true });
  });

  it('refuses a name, which has no role to look up', () => {
    expect(() => UI.components.element('Total' as unknown as ReturnType<typeof UI.by.testId>)).toThrow(
      'UI.components.element takes a UI.by locator: "Total" names nothing without a role. A region of that name is UI.components.section(\'Total\').',
    );
  });

  it('leaves the named region to UI.components.section', () => {
    expect(UI.components.section('Delivery').select).toEqual({ kind: 'role', role: 'region', name: 'Delivery' });
  });
});

describe('pages and factories', () => {
  it('install a UI.by.css toaster as a CSS journal', async () => {
    const spy = recordingClient();
    useDrivers({ browser: Drivers.browser(spy.client) });
    const layout = UI.layout({ description: 'Chrome', scope: UI.by.css('header'), elements: { toasts: UI.components.toaster(UI.by.css('.toast')) } });

    usePages([layout]);
    await registerDeclaredPages();

    expect(spy.installed()[0]).toMatchObject({ select: '.toast', selectKind: 'css', mode: 'journal' });
  });

  it('refuse to read the journal of a page left out of initSemantics({ pages }), which would see nothing', () => {
    useDrivers({ browser: Drivers.browser(recordingClient().client) });
    const listed = UI.layout({ description: 'Chrome', scope: UI.by.css('header'), elements: { toasts: UI.components.toaster(UI.by.css('.toast')) } });
    const forgotten = UI.page({ route: '/tasks', scope: UI.by.css('main'), access: 'public', description: 'Tasks', elements: { saved: UI.components.toaster(UI.by.css('.saved')) } });

    usePages([listed]);

    expect(() => listed.toasts).not.toThrow();
    expect(() => forgotten.saved).toThrow(/"Tasks" is not listed in initSemantics\(\{ pages \}\)/);
  });

  it('read a toaster as state when it asks, without installing it as a journal', async () => {
    const spy = recordingClient();
    useDrivers({ browser: Drivers.browser(spy.client) });
    const layout = UI.layout({ description: 'Chrome', scope: UI.by.css('header'), elements: { shown: UI.components.toaster(UI.by.css('.toast'), { read: 'state' }) } });

    usePages([layout]);
    await registerDeclaredPages();

    expect(spy.installed()).toEqual([]);
    expect((layout.shown as unknown as { form: string }).form).toBe('state');
  });

  // 105: `.visible` says what a toaster shows now, `shown` being the verb of what appeared during the When.
  it('also read what a toaster shows right now under the name visible', async () => {
    const spy = recordingClient();
    useDrivers({ browser: Drivers.browser(spy.client) });
    const layout = UI.layout({ description: 'Chrome', scope: UI.by.css('header'), elements: { toasts: UI.components.toaster(UI.by.css('.toast')) } });

    const visible = layout.toasts.visible as unknown as { form: string; name: string; semanticFamily: string; mark(): Promise<unknown>; since(m: unknown): Promise<unknown> };
    await visible.since(await visible.mark());

    expect(visible.form).toBe('state');
    expect(visible.semanticFamily).toBe('state');
    expect(visible.name).toBe((layout.toasts as unknown as { name: string }).name);
    expect(spy.snapshots.at(-1)).toMatchObject({ subject: 'layout::toasts', mode: 'state', select: '.toast' });
  });

  it('pass the client the elements to read within the scope', async () => {
    const spy = recordingClient();
    useDrivers({ browser: Drivers.browser(spy.client) });
    const page = UI.page({ route: '/r', scope: UI.by.css('main'), access: 'public', description: 'R', elements: { rows: UI.components.table('Commandes') } });
    const rows = page.rows as unknown as { mark(): Promise<unknown>; since(m: unknown): Promise<unknown> };

    await rows.since(await rows.mark());

    expect(spy.snapshots.at(-1)?.items).toBe('tr:has(td)');
  });

  it('expose a readable element that also carries what is needed to act on it', () => {
    useDrivers({ browser: Drivers.browser(recordingClient().client) });
    const page = UI.page({ route: '/r', scope: UI.by.css('main'), access: 'public', description: 'R', elements: { status: UI.components.dropdown('Statut') } });

    expect(elementOf(page.status)?.kind).toBe(Kind.DROPDOWN);
    expect(elementOf(UI.by.css('x'))).toBeUndefined();
  });
});

describe('element-specific gestures', () => {
  it('choose an option of a dropdown', () => {
    expect(gesturesToChoose(UI.components.dropdown('Statut'), 'Done')).toEqual([
      { verb: 'select', target: { kind: 'label', value: 'Statut' }, option: 'Done' },
    ]);
  });

  it('click the tab of that name in its bar', () => {
    expect(gesturesToChoose(UI.components.tabs(UI.by.css('nav'), { tab: 'link' }), 'Activité')).toEqual([
      { verb: 'click', target: { kind: 'role', role: 'link', name: 'Activité', within: { kind: 'css', value: 'nav' } } },
    ]);
  });

  it('open a menu before choosing its entry', () => {
    expect(gesturesToChoose(UI.components.menu('Mon compte'), 'Se déconnecter')).toEqual([
      { verb: 'click', target: { kind: 'role', role: 'button', name: 'Mon compte' } },
      { verb: 'click', target: { kind: 'role', role: 'menuitem', name: 'Se déconnecter' } },
    ]);
  });

  it('refuse to choose in an element that offers no choice', () => {
    expect(() => gesturesToChoose(UI.components.alert('a'), 'x')).toThrow(/UI\.components\.dropdown, UI\.components\.tabs, UI\.components\.menu/);
  });

  it('confirm a dialog by the action it declares', () => {
    expect(gestureToAnswer(UI.components.dialog(UI.by.role('dialog'), { confirm: 'OK' }), 'confirm').target).toMatchObject({ name: 'OK' });
  });

  it('expand a collapsed element by clicking its trigger', () => {
    expect(gestureToDisclose(UI.components.disclosure('Récapitulatif'), true, false)).toEqual({ verb: 'click', target: { kind: 'role', role: 'button', name: 'Récapitulatif' } });
  });

  it('do not click an element already in the wanted state, where the click would do the opposite', () => {
    expect(gestureToDisclose(UI.components.disclosure('Récapitulatif'), true, true)).toBeUndefined();
    expect(gestureToDisclose(UI.components.disclosure('Récapitulatif'), false, false)).toBeUndefined();
  });

  it('say when a disclosure’s trigger is not on screen', () => {
    expect(() => gestureToDisclose(UI.components.disclosure('Récapitulatif'), true, undefined)).toThrow(/not on screen/);
  });

  it('explain the remedy when a disclosure’s state cannot be read', () => {
    expect(() => gestureToDisclose(UI.components.disclosure('Récapitulatif'), true, null)).toThrow(/content: UI\.by\.css/);
  });

  it('refuse to expand what is not a disclosure', () => {
    expect(() => gestureToDisclose(UI.components.menu('m'), true, false)).toThrow(/UI\.components\.disclosure/);
  });

  it('explain the remedy when the dialog does not declare the action', () => {
    expect(() => gestureToAnswer(UI.components.dialog('d'), 'dismiss')).toThrow(/dismiss: 'Cancel'/);
  });
});

describe('missingTab', () => {
  it('says nothing when the bar shows the tab', () => {
    expect(missingTab('Compte', ['Tâches', 'Compte'])).toBeUndefined();
  });

  it('names the tabs present when the requested one is missing', () => {
    expect(missingTab('Comptes', ['Tâches', 'Compte'])?.message).toBe(
      'choose "Comptes": no tab of that name in the tab bar — it shows "Tâches", "Compte".',
    );
  });

  it('says no tab is on screen when the bar shows nothing', () => {

    expect(missingTab('Tâches', [])?.message).toMatch(/no tab on screen/);
  });
});

describe('a reading given to an element', () => {
  const read = (element: Element) => ({ amount: element.textContent });

  it('is refused with `fields`, which would be ignored', () => {
    expect(() => UI.components.section('Total', { data: read, fields: { amount: '.amount' } })).toThrow('gives both `data` and `fields`');
    expect(() => UI.components.list(UI.by.css('li'), { data: read, fields: { sku: '.sku' } })).toThrow('gives both `data` and `fields`');
  });

  it('is accepted with `fields` on a list with row actions, whose fields find a row', () => {
    const rows = () => UI.components.list(UI.by.css('li'), { data: read, fields: { sku: '.sku' }, actions: { remove: 'Remove' } });

    expect(rows).not.toThrow();
  });
});

describe('the reading of a link', () => {
  const linkRead = (markup: string) => {
    const holder = document.createElement('div');
    holder.innerHTML = markup;
    return UI.components.link('Help').data(holder.firstElementChild!);
  };

  it('tells whether it is disabled, by the rule of a button', () => {
    expect(linkRead('<a href="/guide">Help</a>')).toEqual({ text: 'Help', href: '/guide', enabled: true });
    expect(linkRead('<a href="/guide" aria-disabled="true">Help</a>')).toEqual({ text: 'Help', href: '/guide', enabled: false });
  });
});
