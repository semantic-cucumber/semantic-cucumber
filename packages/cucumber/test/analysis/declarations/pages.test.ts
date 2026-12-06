import { describe, expect, it } from 'vitest';
import { readPages, unreadLocatorsOf } from '../../../src/analysis/declarations/pages';
import { readLocator } from '../../../src/analysis/sources/written-locators';
import type { ProjectSources } from '../../../src/analysis/sources/project-sources';

describe('readPages', () => {
  it('reads the line of the route wherever it is written among the fields of the page', () => {
    const source = [
      'export const TasksPage = UI.page({',
      '  elements: {',
      "    taskList: UI.components.section(UI.by.testId('tasks')),",
      "    add: UI.components.button('Add'),",
      '  },',
      "route: '/tasks',",
      "  access: 'public',",
      "  description: 'The tasks',",
      '});',
    ].join('\n');

    expect(readPages(source)[0]?.routeLine).toBe(6);
  });

  it('reads a page’s route, description and regions, with each one’s kind and caption', () => {
    const source = `
      export const TasksPage = UI.page({
        route: '/tasks',
        access: 'public',
        description: "L'onglet des tâches",
        elements: {
          taskList: UI.components.section(UI.by.testId('tasks'), { description: 'La liste des tâches' }),
          dialog: UI.components.dialog(UI.by.css('dialog[open]')),
        },
      });`;

    expect(readPages(source)).toEqual([
      {
        variable: 'TasksPage',
        kind: 'page',
        route: '/tasks',
        routeLine: 3,
        description: "L'onglet des tâches",
        role: 'CONTENT',
        access: 'public',
        regions: [
          { key: 'taskList', kind: 'SECTION', description: 'La liste des tâches', selector: '[data-testid="tasks"]', serialized: { kind: 'testId', value: 'tasks' } },
          { key: 'dialog', kind: 'DIALOG', selector: 'dialog[open]', serialized: { kind: 'css', value: 'dialog[open]' } },
        ],
        targets: [],
      },
    ]);
  });

  it('does not take a region’s caption for the page’s description', () => {
    const source = `
      const P = UI.page({
        elements: { a: UI.components.section(UI.by.css('x'), { description: 'la région' }) },
        route: '/p',
        access: 'public',
      });`;

    expect(readPages(source)[0]?.description).toBeUndefined();
  });

  it('reads who may see the page, as it declares it', () => {
    const source = `const Albums = UI.page({ route: '/albums', access: 'authenticated', description: 'Albums', elements: {} });`;

    expect(readPages(source)[0]?.access).toBe('authenticated');
  });

  // A selector's own options never say who may see the page.
  it('reads no access from a selector nor from a page that declares none', () => {
    const source = `const Forbidden = UI.page({ route: '/forbidden', role: PageRole.FORBIDDEN, description: 'Refus', elements: { a: UI.components.section(UI.by.css('x'), { access: 'public' }) } });`;

    expect(readPages(source)[0]?.access).toBeUndefined();
  });

  it('reads the access outcome the page role declares', () => {
    const source = `const Forbidden = UI.page({ route: '/forbidden', role: PageRole.FORBIDDEN, description: 'Refus', elements: {} });`;

    expect(readPages(source)[0]?.role).toBe('FORBIDDEN');
  });

  it('keeps each action target with its locator as written', () => {
    const source = `
      const HomePage = UI.page({
        route: '/',
        access: 'public',
        description: "L'accueil",
        elements: {
          signIn: UI.by.role('link', { name: 'Me connecter (ici)' }),
          logo: UI.by.testId("logo"),
        },
      });`;

    expect(readPages(source)[0]?.targets).toEqual([
      { key: 'signIn', locator: "UI.by.role('link', { name: 'Me connecter (ici)' })", serialized: { kind: 'role', role: 'link', name: 'Me connecter (ici)' }, type: 'link' },
      { key: 'logo', locator: 'UI.by.testId("logo")', serialized: { kind: 'testId', value: 'logo' } },
    ]);
  });

  // Every row holds the same button: one action of the page, repeated, as coverage counts it.
  it('keeps the actions a list declares for its rows as targets of the page, named after the list', () => {
    const source = `
      const AlbumPage = UI.page({
        route: '/albums/:id',
        access: 'authenticated',
        description: 'An album',
        elements: {
          accesses: UI.components.list(UI.by.css('li'), { fields: { name: 'strong' }, actions: { withdraw: UI.components.button('Retirer') } }),
        },
      });`;

    expect(readPages(source)[0]?.targets).toEqual([
      {
        key: 'accesses.withdraw',
        locator: "UI.components.button('Retirer')",
        serialized: { kind: 'role', role: 'button', name: 'Retirer', within: { kind: 'css', value: 'li' } },
        type: 'button',
      },
    ]);
  });

  it('reads how a region is read when its declaration says it, a journal or a state', () => {
    const source = `const P = UI.page({ route: '/p', access: 'public', elements: { notices: UI.components.alert(UI.by.css('.n'), { read: 'journal' }), confirm: UI.components.dialog({ heading: 'Sure?' }) } });`;

    expect(readPages(source)[0]?.regions.map((region) => [region.key, region.kind, region.read])).toEqual([
      ['notices', 'ALERT', 'journal'],
      ['confirm', 'DIALOG', undefined],
    ]);
  });

  it('recognises a layout, which has no route', () => {
    const source = `const Layout = UI.layout({ description: 'Chrome', elements: { toasts: UI.components.toaster(UI.by.css('t')) } });`;

    expect(readPages(source)[0]).toMatchObject({ variable: 'Layout', kind: 'layout', description: 'Chrome', regions: [{ key: 'toasts', kind: 'TOASTER' }] });
    expect(readPages(source)[0]?.route).toBeUndefined();
  });

  it('keeps no selector for a region located other than by CSS', () => {
    const source = `const P = UI.page({ route: '/p', access: 'public', elements: { a: UI.components.section(UI.by.role('region')) } });`;

    expect(readPages(source)[0]?.regions[0]?.selector).toBeUndefined();
  });

  it('reads a region’s kind from its factory name', () => {
    const source = `
      const TasksPage = UI.page({
        route: '/tasks',
        access: 'public',
        description: 'Tâches',
        elements: {
          taskList: UI.components.list(UI.by.testId('task-row'), { fields: { title: '.title' }, description: 'La liste' }),
          dialog: UI.components.dialog(UI.by.role('dialog'), { confirm: 'Confirm' }),
          status: UI.components.dropdown('Statut'),
          toasts: UI.components.toaster(UI.by.css('app-toaster .toast')),
          summary: UI.components.disclosure(UI.by.css('app-order-summary header'), { content: UI.by.css('app-order-summary section') }),
          total: UI.components.element(UI.by.testId('cart-total'), { fields: { amount: '.amount' } }),
        },
      });`;

    expect(readPages(source)[0]?.regions).toEqual([
      { key: 'taskList', kind: 'LIST', description: 'La liste', selector: '[data-testid="task-row"]', serialized: { kind: 'testId', value: 'task-row' } },
      { key: 'dialog', kind: 'DIALOG', serialized: { kind: 'role', role: 'dialog' }, confirm: { kind: 'role', role: 'button', name: 'Confirm' } },
      { key: 'status', kind: 'DROPDOWN', serialized: { kind: 'label', value: 'Statut' } },
      { key: 'toasts', kind: 'TOASTER', selector: 'app-toaster .toast', serialized: { kind: 'css', value: 'app-toaster .toast' } },
      { key: 'summary', kind: 'DISCLOSURE', selector: 'app-order-summary header', serialized: { kind: 'css', value: 'app-order-summary header' } },
      { key: 'total', kind: 'ELEMENT', selector: '[data-testid="cart-total"]', serialized: { kind: 'testId', value: 'cart-total' } },
    ]);
  });

  it('reads the role of the choices of a tab bar and of a menu, a tab and a menu entry when the declaration does not say', () => {
    const source = `const Layout = UI.layout({ description: 'Chrome', elements: {
      tabs: UI.components.tabs(UI.by.css('header nav'), { tab: 'link', description: 'The navigation' }),
      views: UI.components.tabs(UI.by.css('[role="tablist"]')),
      accountMenu: UI.components.menu(UI.by.testId('signed-in-as')),
      linksMenu: UI.components.menu(UI.by.css('.more'), { entry: 'link' }),
      computed: UI.components.tabs(UI.by.css('.views'), { tab: roleOfTheViews() }),
    } });`;

    expect(readPages(source)[0]?.regions.map((region) => [region.key, region.choiceRole])).toEqual([
      ['tabs', 'link'],
      ['views', 'tab'],
      ['accountMenu', 'menuitem'],
      ['linksMenu', 'link'],
      ['computed', undefined],
    ]);
  });

  it('reads the confirm and dismiss of a dialog written as locators, as the dialog looks them up inside it', () => {
    const source = `const OrderPage = UI.page({ route: '/orders/:id', access: 'public', elements: {
      cancelDialog: UI.components.dialog('Cancel this order?', { confirm: UI.by.testId('confirm-cancel'), dismiss: UI.components.button('Keep it') }),
    } });`;

    expect(readPages(source)[0]?.regions[0]).toMatchObject({
      confirm: { kind: 'testId', value: 'confirm-cancel' },
      dismiss: { kind: 'role', role: 'button', name: 'Keep it' },
    });
  });

  it('reads the actions of the rows of a list, a name being a button, as the list looks them up inside each row', () => {
    const source = `const OrdersPage = UI.page({ route: '/orders', access: 'public', elements: {
      orders: UI.components.list(UI.by.css('li.order'), { fields: { number: '.number' }, actions: { cancel: 'Cancel', track: UI.by.testId('track') } }),
    } });`;

    const targets = readPages(source)[0]?.targets.map(({ key, serialized }) => ({ key, serialized }));
    expect(targets).toHaveLength(2);
    expect(targets).toEqual(
      expect.arrayContaining([
        { key: 'orders.cancel', serialized: { kind: 'role', role: 'button', name: 'Cancel', within: { kind: 'css', value: 'li.order' } } },
        { key: 'orders.track', serialized: { kind: 'testId', value: 'track', within: { kind: 'css', value: 'li.order' } } },
      ]),
    );
  });

  it('reads every action of a dialog whose options carry comments at the end of a line, an apostrophe included', () => {
    const source = `const OrderPage = UI.page({ route: '/orders/:id', access: 'public', elements: {
      cancelDialog: UI.components.dialog('Cancel this order?', { // the order's own dialog
        confirm: 'Yes, cancel it', // don't rename it
        dismiss: 'Keep it',
      }),
    } });`;

    expect(readPages(source)[0]?.regions[0]).toMatchObject({
      confirm: { kind: 'role', role: 'button', name: 'Yes, cancel it' },
      dismiss: { kind: 'role', role: 'button', name: 'Keep it' },
    });
    expect(readPages(source)[0]?.regions[0]?.unreadActions).toBeUndefined();
  });

  it('reads the actions of dialog options written as const', () => {
    const source = `const CartPage = UI.page({ route: '/cart', access: 'public', elements: { checkout: UI.components.dialog('Place your order', { confirm: 'Place the order' } as const) } });`;

    expect(readPages(source)[0]?.regions[0]?.confirm).toEqual({ kind: 'role', role: 'button', name: 'Place the order' });
  });

  it('reads the confirm of a dialog given by a constant', () => {
    const source = `const YES = 'Yes, cancel it';
    const OrderPage = UI.page({ route: '/orders/:id', access: 'public', elements: { cancelDialog: UI.components.dialog('Cancel this order?', { confirm: YES }) } });`;

    const sources: ProjectSources = { read: () => source, isFile: () => true, list: () => ['/project/order.page.ts'] };

    expect(readPages(source, { file: '/project/order.page.ts', sources })[0]?.regions[0]?.confirm).toEqual({ kind: 'role', role: 'button', name: 'Yes, cancel it' });
  });

  it('lists as unread the confirm of a dialog computed at run time', () => {
    const source = `const OrderPage = UI.page({ route: '/orders/:id', access: 'public', elements: { cancelDialog: UI.components.dialog('Cancel this order?', { confirm: labelOf(order) }) } });`;
    const page = readPages(source)[0]!;

    expect(page.regions[0]?.confirm).toBeUndefined();
    expect(unreadLocatorsOf(page)).toEqual([{ element: 'OrderPage.cancelDialog.confirm', expression: 'labelOf(order)' }]);
  });

  it('reads a description written with an escaped apostrophe', () => {
    const source = `const P = UI.page({ route: '/p', access: 'public', elements: { d: UI.components.dialog('New task', { description: 'La création d\\'une tâche' }) } });`;

    expect(readPages(source)[0]?.regions[0]?.description).toBe("La création d'une tâche");
  });

  it('reads a name given to a factory as its role’s accessible name', () => {
    const source = `const P = UI.page({ route: '/p', access: 'public', elements: { orders: UI.components.table('Commandes') } });`;

    expect(readPages(source)[0]?.regions[0]).toEqual({ key: 'orders', kind: 'TABLE', serialized: { kind: 'role', role: 'table', name: 'Commandes' } });
  });

  it('types a locator declared with UI.by.role by its role', () => {
    const source = `
      const P = UI.page({ route: '/p', access: 'public', elements: {
        save: UI.by.role('button', 'Save'),
        name: UI.by.label('Name'),
      } });`;

    expect(readPages(source)[0]?.targets).toEqual([
      { key: 'save', locator: "UI.by.role('button', 'Save')", serialized: { kind: 'role', role: 'button', name: 'Save' }, type: 'button' },
      { key: 'name', locator: "UI.by.label('Name')", serialized: { kind: 'label', value: 'Name' } },
    ]);
  });

  it('ignores a commented-out page', () => {
    expect(readPages(`// const Old = UI.page({ route: '/old', access: 'public', elements: {} });`)).toEqual([]);
  });
});

describe('readLocator', () => {
  it('reads a locator by role and accessible name', () => {
    expect(readLocator("UI.by.role('button', { name: 'New task' })")).toEqual({ kind: 'role', role: 'button', name: 'New task' });
  });

  it('reads a locator by role alone', () => {
    expect(readLocator("UI.by.role('dialog')")).toEqual({ kind: 'role', role: 'dialog' });
  });

  it('reads single-value locators', () => {
    expect(readLocator("UI.by.label('Title')")).toEqual({ kind: 'label', value: 'Title' });
    expect(readLocator('UI.by.testId("save")')).toEqual({ kind: 'testId', value: 'save' });
    expect(readLocator("UI.by.text('C\\'est fait')")).toEqual({ kind: 'text', value: "C'est fait" });
  });

  // By a part of its label by default, a field is found by the whole of it when asked: what the run is given, read.
  it('reads a label asked whole or by a part', () => {
    expect(readLocator("UI.by.label('Password', { exact: true })")).toEqual({ kind: 'label', value: 'Password', exact: true });
    expect(readLocator("UI.by.label('Pass', { exact: false })")).toEqual({ kind: 'label', value: 'Pass' });
    expect(readLocator("UI.by.label('Password', { name: 'x' })")).toBeUndefined();
  });

  it('reads locators, and an accessible name given as a string', () => {
    expect(readLocator("UI.by.role('button', 'Confirm')")).toEqual({ kind: 'role', role: 'button', name: 'Confirm' });
    expect(readLocator("UI.by.css('.toast')")).toEqual({ kind: 'css', value: '.toast' });
  });

  it('reads a name matched as a substring, as UI.by.role asks it', () => {
    expect(readLocator("UI.by.role('button', { name: 'Restart', exact: false })")).toEqual({ kind: 'role', role: 'button', name: 'Restart', exact: false });
  });

  it('does not guess a locator whose value is computed at run time', () => {
    expect(readLocator('UI.by.label(fieldName)')).toBeUndefined();
  });
});

describe('a locator written with constants', () => {
  const ORDERS = '/project/semantics/pages/orders.page.ts';
  const SELECTORS = '/project/semantics/pages/selectors.ts';
  const sourcesOf = (files: Record<string, string>): ProjectSources => ({ read: (file) => files[file] ?? '', isFile: (file) => file in files, list: () => Object.keys(files) });
  const ordersPage = (head: string, rows: string, more = "UI.by.css('button.more')") => `${head}
export const OrdersPage = UI.page({
  route: '/orders',
  elements: {
    orders: UI.components.list(${rows}, { fields: { customer: '.name' }, actions: { actions: ${more} } }),
  },
});`;
  const read = (files: Record<string, string>) => readPages(files[ORDERS]!, { file: ORDERS, sources: sourcesOf(files) })[0]!;

  it('reads a list and its row actions through a constant of the file, as the runtime finds them', () => {
    const page = read({ [ORDERS]: ordersPage("const ORDER_ROW = 'app-order-list-row app-table-row';", 'UI.by.css(ORDER_ROW)') });

    expect(page.regions[0]).toMatchObject({ key: 'orders', serialized: { kind: 'css', value: 'app-order-list-row app-table-row' } });
    expect(page.targets[0]).toMatchObject({
      key: 'orders.actions',
      serialized: { kind: 'css', value: 'button.more', within: { kind: 'css', value: 'app-order-list-row app-table-row' } },
    });
  });

  it('reads a constant imported from a file of the project, and an accessible name given by one', () => {
    const page = read({
      [ORDERS]: ordersPage("import { ROW, ADD } from './selectors';", 'UI.by.css(ROW)', 'UI.components.button(ADD)'),
      [SELECTORS]: "export const ROW = 'app-row';\nexport const ADD = 'Add to wishlist';",
    });

    expect(page.regions[0]?.serialized).toEqual({ kind: 'css', value: 'app-row' });
    expect(page.targets[0]?.serialized).toEqual({ kind: 'role', role: 'button', name: 'Add to wishlist', within: { kind: 'css', value: 'app-row' } });
  });

  it('does not guess a value it cannot follow: a let, or a template with holes', () => {
    expect(read({ [ORDERS]: ordersPage("let row = 'app-row';", 'UI.by.css(row)') }).regions[0]?.serialized).toBeUndefined();
    expect(readLocator('UI.by.css(`a[href="${sku}"]`)')).toBeUndefined();
  });
});

describe('readPages on the elements and the locators of a page', () => {
  const source = `
    export const CartPage = UI.page({
      route: '/cart',
      access: 'public',
      description: 'The cart',
      elements: {
        checkOut: UI.components.button('Check out'),
        help: UI.components.link(UI.by.css('a.help'), { description: 'The help' }),
        lines: UI.components.list(UI.by.css('.lines li'), { fields: { name: '.name' }, actions: { remove: UI.components.button('Remove') } }),
        removal: UI.components.dialog('Remove the line', { confirm: UI.components.button('Remove'), dismiss: 'Keep' }),
        promoCode: UI.components.textbox('Promo code', { error: UI.by.testId('promo-error') }),
        note: UI.components.textbox(UI.by.css('#note')),
        giftWrapping: UI.components.checkbox('Gift wrapping', { description: 'Whether the order is wrapped' }),
        darkMode: UI.components.checkbox(UI.by.role('switch', 'Dark mode')),
        delivery: UI.components.radioGroup('Delivery', { description: 'How the order travels' }),
        wrapping: UI.components.radioGroup(UI.by.testId('wrapping')),
        giftWrap: UI.by.label('Gift wrapping'),
        // gone: UI.by.css('.old'),
        shortForm: by.css('.short'),
        'search-box': UI.by.label('Search'),
      },
    });`;
  const [page] = readPages(source);

  it('reads a button or a link among the elements as a region of its kind, found by its role and name', () => {
    expect(page?.regions.slice(0, 2)).toEqual([
      { key: 'checkOut', kind: 'BUTTON', serialized: { kind: 'role', role: 'button', name: 'Check out' }, locator: "UI.components.button('Check out')" },
      { key: 'help', kind: 'LINK', description: 'The help', selector: 'a.help', serialized: { kind: 'css', value: 'a.help' }, locator: "UI.components.link(UI.by.css('a.help'), { description: 'The help' })" },
    ]);
  });

  it('reads a textbox among the elements as a region found by its label, acted on like a button', () => {
    expect(page?.regions.filter((region) => region.kind === 'TEXTBOX')).toEqual([
      { key: 'promoCode', kind: 'TEXTBOX', serialized: { kind: 'label', value: 'Promo code' }, locator: "UI.components.textbox('Promo code', { error: UI.by.testId('promo-error') })" },
      { key: 'note', kind: 'TEXTBOX', selector: '#note', serialized: { kind: 'css', value: '#note' }, locator: "UI.components.textbox(UI.by.css('#note'))" },
    ]);
  });

  it('reads a checkbox among the elements as a region found by its label, a switch by its locator, acted on like a button', () => {
    expect(page?.regions.filter((region) => region.kind === 'CHECKBOX')).toEqual([
      {
        key: 'giftWrapping',
        kind: 'CHECKBOX',
        description: 'Whether the order is wrapped',
        serialized: { kind: 'label', value: 'Gift wrapping' },
        locator: "UI.components.checkbox('Gift wrapping', { description: 'Whether the order is wrapped' })",
      },
      { key: 'darkMode', kind: 'CHECKBOX', serialized: { kind: 'role', role: 'switch', name: 'Dark mode' }, locator: "UI.components.checkbox(UI.by.role('switch', 'Dark mode'))" },
    ]);
  });

  it('reads a radio group among the elements as a region found by its role and name, its radios as its choices', () => {
    expect(page?.regions.filter((region) => region.kind === 'RADIOGROUP')).toEqual([
      {
        key: 'delivery',
        kind: 'RADIOGROUP',
        description: 'How the order travels',
        serialized: { kind: 'role', role: 'radiogroup', name: 'Delivery' },
        choiceRole: 'radio',
        locator: "UI.components.radioGroup('Delivery', { description: 'How the order travels' })",
      },
      {
        key: 'wrapping',
        kind: 'RADIOGROUP',
        selector: '[data-testid="wrapping"]',
        serialized: { kind: 'testId', value: 'wrapping' },
        choiceRole: 'radio',
        locator: "UI.components.radioGroup(UI.by.testId('wrapping'))",
      },
    ]);
  });

  it('reads the actions of a dialog and of a list row given as button components, as the locators the runtime acts on', () => {
    const removal = page?.regions.find((region) => region.key === 'removal');

    expect(removal?.confirm).toEqual({ kind: 'role', role: 'button', name: 'Remove' });
    expect(removal?.dismiss).toEqual({ kind: 'role', role: 'button', name: 'Keep' });
    expect(page?.targets.find((target) => target.key === 'lines.remove')?.serialized).toEqual({ kind: 'role', role: 'button', name: 'Remove', within: { kind: 'css', value: '.lines li' } });
  });

  it('reads a bare locator among the elements as a target, never one written in the options of an element', () => {
    expect(page?.regions.map((region) => region.key)).not.toContain('giftWrap');
    expect(page?.targets.filter((target) => !target.key.includes('.'))).toEqual([
      { key: 'giftWrap', locator: "UI.by.label('Gift wrapping')", serialized: { kind: 'label', value: 'Gift wrapping' } },
      { key: 'shortForm', locator: "UI.by.css('.short')", serialized: { kind: 'css', value: '.short' } },
      { key: 'search-box', locator: "UI.by.label('Search')", serialized: { kind: 'label', value: 'Search' } },
    ]);
  });

  it('reads nothing under the former names, selectors and targets', () => {
    const former = readPages(['const P = UI.page({', "route: '/p', access: 'public',", "selectors: { a: UI.components.section('A') },", "targets: { b: UI.by.label('B') } });"].join('\n'))[0];

    expect([former?.regions, former?.targets]).toEqual([[], []]);
  });
});

describe('a page written in the short form', () => {
  const long = `
    export const CartPage = UI.page({
      route: '/cart',
      access: 'public',
      description: 'The cart',
      elements: {
        lines: UI.components.list(UI.by.testId('cart-line'), { actions: { remove: UI.by.role('button', 'Remove'), keep: UI.components.button('Keep') } }),
        total: UI.components.element(UI.by.testId('cart-total')),
        checkOut: UI.components.button('Check out'),
        coupon: UI.components.textbox(UI.by.label('Coupon', { exact: true })),
        promo: UI.by.css('.promo'),
      },
    });`;
  const short = long.replaceAll('UI.components.', 'components.').replaceAll('UI.by.', 'by.');

  it('is read as the same page as the long form, its elements, its locators and its row actions alike', () => {
    expect(short).not.toContain('UI.by');
    expect(readPages(`const { components, by } = UI;\n${short}`)).toEqual(readPages(`\n${long}`));
  });

  it('keeps in the model the long form of what it declares, whichever it wrote', () => {
    const [page] = readPages(short);

    expect(page?.regions.find((region) => region.key === 'checkOut')?.locator).toBe("UI.components.button('Check out')");
    expect(page?.regions.find((region) => region.key === 'coupon')?.locator).toBe("UI.components.textbox(UI.by.label('Coupon', { exact: true }))");
    expect(page?.targets.map((target) => [target.key, target.locator])).toEqual([
      ['promo', "UI.by.css('.promo')"],
      ['lines.remove', "UI.by.role('button', 'Remove')"],
      ['lines.keep', "UI.components.button('Keep')"],
    ]);
  });

  it('reads a locator a step is given in the short form', () => {
    expect(readLocator("by.css('.promo')")).toEqual({ kind: 'css', value: '.promo' });
    expect(readLocator("components.button('Close')")).toEqual({ kind: 'role', role: 'button', name: 'Close' });
  });
});
