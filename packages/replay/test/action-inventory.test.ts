// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { INVENTORY_SOURCE, MAX_INTERACTIVES } from '../src/action-inventory';

type Inventory = (
  root: Document,
  visible: (element: Element) => boolean,
  locate: (element: Element) => object,
  target: Element | null,
  containers?: readonly string[],
  targets?: readonly string[],
  focused?: Element | null,
  through?: Element | null,
  scopes?: readonly string[],
  screen?: { cut?: true },
) => Adapters.ReplayInteractive[];
const inventory = new Function(`return (${INVENTORY_SOURCE})`)() as Inventory;

/** The inventory of `html`, every element visible unless it carries `data-invisible`. */
function inventoryOf(html: string, target?: string): Adapters.ReplayInteractive[] {
  document.body.innerHTML = html;
  const acted = target === undefined ? null : document.querySelector(target);
  return inventory(document, (element) => !element.hasAttribute('data-invisible'), () => ({}), acted);
}

/** How a screen parts an element from the others of its place: as rows of a list, as blocks of one row, as entries of a menu. */
const partedAs = (element: Adapters.ReplayInteractive) => [element.rows !== undefined ? 'rows' : '', element.cells !== undefined ? 'cells' : '', element.entry === true ? 'entry' : ''].filter(Boolean).join('+') || 'apart';

const BOARD = `
  <div class="column"><h2>Todo</h2><ul>
    <li class="card"><span>Ship v1</span><button aria-label="Edit Ship v1">✎</button><button>Delete</button></li>
    <li class="card ng-star-inserted"><span>Relire</span><button aria-label="Edit Relire">✎</button><button>Delete</button></li>
  </ul></div>
  <div class="column"><h2>Done</h2><ul>
    <li class="card"><span>Write tests</span><button aria-label="Edit Write tests">✎</button><button>Delete</button></li>
  </ul></div>`;

describe('the action inventory', () => {
  it('says, of each element, which of the containers the pages declare it stands in', () => {
    document.body.innerHTML = `<ul><li class="order"><button>Cancel</button></li></ul><div data-testid="filters"><button>Cancel</button></div>`;
    const found = inventory(document, () => true, () => ({}), null, ['li.order', '[data-testid="filters"]']);

    expect(found.map((element) => element.inside)).toEqual([['li.order'], ['[data-testid="filters"]']]);
  });

  it('says, of each element, which of the targets the pages declare by CSS select it, and not those that only hold it', () => {
    document.body.innerHTML = `<ul><li class="row"><a class="name" href="/rows/1">First</a><button class="count">?</button></li></ul>`;
    const found = inventory(document, () => true, () => ({}), null, ['li.row'], ['.count', 'li.row', 'li.row >> nth=0']);

    expect(found.map((element) => [element.name, element.selectedBy])).toEqual([
      ['First', []],
      ['?', ['.count']],
    ]);
  });

  it('says nothing of the targets when the pages declare none by CSS', () => {
    document.body.innerHTML = `<ul><li class="row"><button class="count">?</button></li></ul>`;
    const found = inventory(document, () => true, () => ({}), null, ['li.row']);

    expect(found.map((element) => element.selectedBy)).toEqual([undefined]);
  });

  it('says, of each element, how many levels up stands each declared scope root that holds it', () => {
    document.body.innerHTML = `<div id="app"><header><nav><a href="/">Home</a></nav><a class="brand" href="/">Shop</a></header>
      <main><section><button>Buy</button></section></main></div><div role="dialog"><button>Close</button></div>`;
    const found = inventory(document, () => true, () => ({}), null, undefined, undefined, null, null, ['header', 'main', '#app', '.brand']);

    expect(found.map((element) => [element.name, element.scopes])).toEqual([
      ['Home', { header: 2, '#app': 3 }],
      ['Shop', { header: 1, '#app': 2, '.brand': 0 }],
      ['Buy', { main: 2, '#app': 3 }],
      ['Close', {}],
    ]);
  });

  // Said to hold every element, a root the page cannot read would take the whole screen from the scopes really declared.
  it('says no scope root holds an element when the page cannot read its selector', () => {
    document.body.innerHTML = `<main><button>Buy</button></main>`;
    const closest = Element.prototype.closest;
    const asABrowser = vi.spyOn(Element.prototype, 'closest').mockImplementation(function (this: Element, selector: string) {
      if (selector === 'main[') throw new SyntaxError(`'${selector}' is not a valid selector`);
      return closest.call(this, selector);
    });
    const found = inventory(document, () => true, () => ({}), null, undefined, undefined, null, null, ['main[', 'main']);
    asABrowser.mockRestore();

    expect(found.map((element) => element.scopes)).toEqual([{ main: 1 }]);
  });

  it('says, of each element in an open dialog or menu, that overlay by its role and name, and the button that opened it', () => {
    const found = inventoryOf(`<button>Outside</button>
      <div role="dialog" aria-label="Remove the line"><div role="toolbar" aria-label="Choices"><button>Remove</button></div></div>
      <dialog open aria-labelledby="edit-title"><h2 id="edit-title">Edit the address</h2><button>Save</button></dialog>
      <button data-testid="account" aria-controls="account-menu">Your account</button>
      <ul id="account-menu" role="menu"><li role="menuitem">My orders</li></ul>`);

    expect(found.map((element) => [element.name, element.overlay])).toEqual([
      ['Outside', undefined],
      ['Remove', { role: 'dialog', name: 'Remove the line' }],
      ['Save', { role: 'dialog', name: 'Edit the address' }],
      ['Your account', undefined],
      ['My orders', { role: 'menu', name: '', trigger: { role: 'button', name: 'Your account', testId: 'account' } }],
    ]);
  });

  it('says nothing of scopes when no page declares one to look for', () => {
    expect(inventoryOf(`<main><button>Buy</button></main>`).map((element) => element.scopes)).toEqual([undefined]);
  });

  it('says an entry of a menu stands in the trigger that controls its menu, wherever the menu is in the document', () => {
    document.body.innerHTML = `<header><button data-testid="signed-in-as" aria-controls="account-menu">customer@demo-shop.test</button></header>
      <div class="overlay"><ul id="account-menu" role="menu" aria-label="Your account"><li role="menuitem">My orders</li></ul></div>
      <ul role="menu" aria-label="Sort"><li role="menuitem">By price</li></ul>
      <button class="help" aria-owns="help-menu">Help</button><ul id="help-menu" role="menu" aria-label="Help"><li role="menuitem">Contact</li></ul>`;
    const found = inventory(document, () => true, () => ({}), null, ['[data-testid="signed-in-as"]', '.help']);

    expect(found.map((element) => [element.name, element.inside])).toEqual([
      ['customer@demo-shop.test', ['[data-testid="signed-in-as"]']],
      ['My orders', ['[data-testid="signed-in-as"]']],
      ['By price', []],
      ['Help', ['.help']],
      ['Contact', ['.help']],
    ]);
  });

  it('concludes nothing from a container written for the engine of the driver, which the page cannot read', () => {
    document.body.innerHTML = `<ul><li class="order"><button>Cancel</button></li></ul><div data-testid="filters"><button>Cancel</button></div>`;
    // A browser throws on a selector it cannot parse, where happy-dom answers null.
    const closest = Element.prototype.closest;
    const asABrowser = vi.spyOn(Element.prototype, 'closest').mockImplementation(function (this: Element, selector: string) {
      if (selector.includes('>>')) throw new SyntaxError(`'${selector}' is not a valid selector`);
      return closest.call(this, selector);
    });
    const found = inventory(document, () => true, () => ({}), null, ['li.order >> nth=0', 'li.order']);
    asABrowser.mockRestore();

    expect(found.map((element) => element.inside)).toEqual([['li.order >> nth=0', 'li.order'], ['li.order >> nth=0']]);
  });

  it('says of each option the list it is a choice of, when the list has a name', () => {
    const found = inventoryOf(`<button>Search</button>
      <ul role="listbox" aria-label="Suggestions"><li role="option">Desk lamp</li><li role="option">Floor lamp</li></ul>`);
    const [search, deskLamp, floorLamp] = found;

    expect(search?.choiceOf).toBeUndefined();
    expect(deskLamp?.choiceOf).toBeDefined();
    expect(floorLamp?.choiceOf).toBe(deskLamp?.choiceOf);
  });

  describe('the numbers of a pagination', () => {
    const choicesOf = (html: string) => inventoryOf(html).map((element) => [element.name, element.choiceOf] as const);

    it('are one choice when each stands in an item showing only its link', () => {
      const found = choicesOf(`<nav><ul class="pages"><li><a href="?p=1">1</a></li><li><a href="?p=2">2</a></li><li><a href="?p=3">3</a></li></ul></nav>`);
      expect(found[0]![1]).toBeDefined();
      expect(new Set(found.map(([, choice]) => choice)).size).toBe(1);
    });

    it('are one choice when they are sibling buttons named Page N', () => {
      const found = choicesOf(`<div class="paginator"><button aria-label="Page 1">1</button><button aria-label="Page 2">2</button><button aria-label="Page 3">3</button></div>`);
      expect(found[0]![1]).toBeDefined();
      expect(new Set(found.map(([, choice]) => choice)).size).toBe(1);
    });

    it('leave Previous and Next their own actions', () => {
      const found = choicesOf(`<div><button>Previous</button><button>1</button><button>2</button><button>Next</button></div>`);
      expect(found.filter(([name]) => name === 'Previous' || name === 'Next').map(([, choice]) => choice)).toEqual([undefined, undefined]);
    });

    it('are no page when a number stands beside an icon, a counter on a command', () => {
      const found = choicesOf(`<header><a href="/messages"><i class="icon"></i>3</a><a href="/alerts"><i class="icon"></i>15</a></header>`);
      expect(found.map(([, choice]) => choice)).toEqual([undefined, undefined]);
    });

    it('are two choices for two paginations of the same markup in two blocks', () => {
      const pagination = `<ul><li><a href="?p=1">1</a></li><li><a href="?p=2">2</a></li></ul>`;
      const found = choicesOf(`<section class="orders">${pagination}</section><section class="parcels">${pagination}</section>`);
      expect(found[0]![1]).toBe(found[1]![1]);
      expect(found[2]![1]).not.toBe(found[0]![1]);
    });

    it('are no choice for the buttons of a toolbar, distinct commands', () => {
      const found = choicesOf(`<div role="toolbar" aria-label="Format"><button>H1</button><button>H2</button><button>H3</button></div>`);
      expect(found.map(([, choice]) => choice)).toEqual([undefined, undefined, undefined]);
    });

    it('are no choice for links whose item shows text beside them', () => {
      const found = choicesOf(`<ul><li><a href="/o/1">Order 1001</a> shipped</li><li><a href="/o/2">Order 1002</a> paid</li></ul>`);
      expect(found.map(([, choice]) => choice)).toEqual([undefined, undefined]);
    });

    it('are no choice in the cells of a table', () => {
      const found = choicesOf(`<table><tr><td><a href="/o/1">1</a></td><td><a href="/o/2">2</a></td></tr></table>`);
      expect(found.map(([, choice]) => choice)).toEqual([undefined, undefined]);
    });

    it('are no choice for a number alone on the screen', () => {
      expect(choicesOf(`<ul><li><a href="?p=1">1</a></li></ul>`).map(([, choice]) => choice)).toEqual([undefined]);
    });
  });

  describe('a group of radio buttons', () => {
    const choicesOf = (html: string) => inventoryOf(html).filter((element) => element.role === 'radio').map((element) => element.choiceOf);

    it('is one choice for the radios sharing a name in a form', () => {
      const [standard, express] = choicesOf(`<form><label><input type="radio" name="delivery"> Standard</label><label><input type="radio" name="delivery"> Express</label></form>`);
      expect(standard).toBeDefined();
      expect(express).toBe(standard);
    });

    it('is one choice for the radios of an element of role radiogroup', () => {
      const [one, two] = choicesOf(`<div role="radiogroup" aria-label="Size"><span role="radio" aria-checked="false">S</span><span role="radio" aria-checked="false">M</span></div>`);
      expect(one).toBeDefined();
      expect(two).toBe(one);
    });

    it('tells apart two groups of one form, standing at two places', () => {
      const [delivery, wrap] = choicesOf(`<form><fieldset><label><input type="radio" name="delivery"> Standard</label></fieldset><section><label><input type="radio" name="wrap"> Gift</label></section></form>`);
      expect(wrap).not.toBe(delivery);
    });

    it('tells apart two groups side by side in one block', () => {
      const [delivery, , wrap] = choicesOf(`<form><div><label><input type="radio" name="delivery"> Standard</label><label><input type="radio" name="delivery"> Express</label><label><input type="radio" name="wrap"> Gift</label><label><input type="radio" name="wrap"> Plain</label></div></form>`);
      expect(wrap).not.toBe(delivery);
    });

    it('is the same choice for the groups of two rows, each named after its row: the copies of one action', () => {
      const [first, second] = choicesOf(`<ul>
        <li class="line"><span>Desk lamp</span><span class="gift"><label><input type="radio" name="gift-1"> Wrap</label><label><input type="radio" name="gift-1"> Plain</label></span></li>
        <li class="line"><span>Chair</span><span class="gift"><label><input type="radio" name="gift-2"> Wrap</label><label><input type="radio" name="gift-2"> Plain</label></span></li>
      </ul>`).filter((_, index) => index % 2 === 0);
      expect(first).toBeDefined();
      expect(second).toBe(first);
    });

    it('holds a radio its form attribute ties to a form placed elsewhere', () => {
      const [inside, outside] = choicesOf(`<form id="order"><label><input type="radio" name="delivery"> Standard</label></form><aside><label><input type="radio" name="delivery" form="order"> Express</label></aside><label><input type="radio" name="delivery"> Pickup</label>`);
      expect(outside).toBe(inside);
    });

    it('is no choice for a radio with neither a name nor a group', () => {
      expect(choicesOf(`<label><input type="radio"> Alone</label>`)).toEqual([undefined]);
    });

    it('names the radiogroup its radios stand in, by its label or by the legend of its fieldset', () => {
      const found = inventoryOf(`<div role="radiogroup" aria-label="Size"><span role="radio" aria-checked="false">S</span></div>
        <fieldset role="radiogroup"><legend> Your rating </legend><label><input type="radio" name="rating" aria-label="1 star"></label></fieldset>
        <fieldset><legend>Delivery</legend><label><input type="radio" name="delivery"> Standard</label></fieldset>`);

      expect(found.map((radio) => radio.container)).toEqual(['radiogroup « Size »', 'radiogroup « Your rating »', undefined]);
    });

    it('passes over a radiogroup without a name to the container around it', () => {
      const found = inventoryOf(`<div role="dialog" aria-label="Edit task"><div role="radiogroup"><span role="radio" aria-checked="false">Urgent</span></div></div>`);

      expect(found.map((radio) => radio.container)).toEqual(['dialog « Edit task »']);
    });

    it('never shares its choice with the options of a list', () => {
      const found = inventoryOf(`<ul role="listbox" aria-label="Suggestions"><li role="option">Desk lamp</li></ul><div role="radiogroup" aria-label="Suggestions"><span role="radio" aria-checked="false">Desk lamp</span></div>`);
      expect(found[0]?.choiceOf).not.toBe(found[1]?.choiceOf);
    });
  });

  it('tells two lists without a name apart by the field that controls each, though an overlay shows both at one place', () => {
    const carriers = inventoryOf(`<input role="combobox" aria-label="Carrier" aria-controls="carriers"><p><input role="combobox" aria-label="City" aria-controls="cities"></p>
      <div class="overlay"><ul role="listbox" id="carriers"><li role="option">Standard</li><li role="option">Express</li></ul></div>`).filter((element) => element.role === 'option');
    const cities = inventoryOf(`<input role="combobox" aria-label="Carrier" aria-controls="carriers"><p><input role="combobox" aria-label="City" aria-controls="cities"></p>
      <div class="overlay"><ul role="listbox" id="cities"><li role="option">Paris</li></ul></div>`).filter((element) => element.role === 'option');

    expect(carriers.map((option) => option.choiceOf)).toEqual([carriers[0]?.choiceOf, carriers[0]?.choiceOf]);
    expect(carriers[0]?.choiceOf).toBeDefined();
    expect(cities[0]?.choiceOf).toBeDefined();
    expect(cities[0]?.choiceOf).not.toBe(carriers[0]?.choiceOf);
  });

  it('says of no list an option whose list has neither a name nor a field that controls it, nor one outside a list', () => {
    const found = inventoryOf(`<ul role="listbox"><li role="option">Paris</li></ul><div role="option">Alone</div>`);

    expect(found.map((option) => option.choiceOf)).toEqual([undefined, undefined]);
  });

  it('says nothing of containers when the pages declare none to look for', () => {
    expect(inventoryOf(`<ul><li class="order"><button>Cancel</button></li></ul>`).map((element) => element.inside)).toEqual([undefined]);
  });

  it('takes the rows of a list for copies though one of them carries a state class', () => {
    const found = inventoryOf(`<ul>
      <li class="order selected"><span>O-1001</span><button>Cancel</button></li>
      <li class="order"><span>O-1002</span><button>Cancel</button></li>
      <li class="order is-highlighted"><span>O-1003</span><button>Cancel</button></li>
    </ul>`);

    expect(found.map(partedAs)).toEqual(['rows', 'rows', 'rows']);
  });

  it('keeps apart two columns that differ by a class of layout or of status, which is no state of display', () => {
    const layout = inventoryOf(`<div class="columns">
      <div class="column is-8"><div class="box"><p>Your cart</p><button>Save</button></div></div>
      <div class="column is-4"><div class="box"><p>Coupon</p><button>Apply coupon</button></div></div>
    </div>`);
    const statuses = inventoryOf(`<div class="board">
      <div class="column open"><h2>Open</h2><button>Close all</button></div>
      <div class="column closed"><h2>Closed</h2><button>Reopen all</button></div>
    </div>`);

    expect([...layout, ...statuses].map(partedAs)).toEqual(['cells', 'cells', 'cells', 'cells']);
  });

  it('keeps the links of a menu apart though the current one carries a state class', () => {
    const found = inventoryOf(`<nav><ul><li class="item is-active"><a href="/a">Catalog</a></li><li class="item"><a href="/b">Cart</a></li><li class="item"><a href="/c">Orders</a></li></ul></nav>`);

    expect(found.map(partedAs)).toEqual(['entry', 'entry', 'entry']);
  });

  it('lists the elements the user can act on, by their role and accessible name', () => {
    const found = inventoryOf(`
      <a href="/tasks">Tasks</a>
      <label for="title">Title</label><input id="title">
      <label><input type="checkbox"> Done</label>
      <select aria-label="Priority"><option>Low</option></select>
      <textarea placeholder="Notes"></textarea>
      <input type="submit" value="Save">
      <div role="tab">Board</div>
      <input type="hidden" name="csrf">
      <p>Plain text</p>`);

    expect(found.map(({ role, name }) => ({ role, name }))).toEqual([
      { role: 'link', name: 'Tasks' },
      { role: 'textbox', name: 'Title' },
      { role: 'checkbox', name: 'Done' },
      { role: 'combobox', name: 'Priority' },
      { role: 'textbox', name: 'Notes' },
      { role: 'button', name: 'Save' },
      { role: 'tab', name: 'Board' },
    ]);
  });

  it('names an image acted on by its alternative text, as a screen reader does, its title failing that', () => {
    const found = inventoryOf(`
      <img src="/marker.svg" alt="Marker" role="button">
      <img src="/pin.svg" title="Pin" role="button">
      <input type="image" src="/search.svg" alt="Search">
      <label>Find a product <input type="image" src="/find.svg" alt="Magnifier"></label>
      <a href="/"><img src="/logo.svg" alt="Home"></a>`);
    expect(found.map(({ role, name }) => ({ role, name }))).toEqual([
      { role: 'button', name: 'Marker' },
      { role: 'button', name: 'Pin' },
      { role: 'button', name: 'Search' },
      { role: 'button', name: 'Find a product' },
      { role: 'link', name: 'Home' },
    ]);
  });

  it('leaves out what is not on screen: invisible, or hidden from assistive technologies', () => {
    const found = inventoryOf(`
      <button data-invisible>Collapsed menu</button>
      <div aria-hidden="true"><button>Behind the dialog</button></div>
      <button>Shown</button>`);
    expect(found.map((element) => element.name)).toEqual(['Shown']);
  });

  it('places an action in the container it acts in', () => {
    const found = inventoryOf(`
      <div role="dialog" aria-label="Edit task"><button>Save</button></div>
      <nav><a href="/">Home</a></nav>
      <form><button>Search</button></form>
      <form aria-label="Filters"><button>Apply</button></form>`);
    expect(found.map((element) => element.container)).toEqual(['dialog « Edit task »', 'navigation', undefined, 'form « Filters »']);
  });

  it('tells when an action is disabled', () => {
    const found = inventoryOf(`<button disabled>Save</button><div role="button" aria-disabled="true">Next</div><button>Cancel</button>`);
    expect(found.map((element) => element.disabled)).toEqual([true, true, undefined]);
  });

  it('tells a form control disabled by its attribute whatever its value, as the browser does', () => {
    const found = inventoryOf(`<button disabled="false">Save</button><input aria-label="E-mail" disabled>`);
    expect(found.map((element) => element.disabled)).toEqual([true, true]);
  });

  it('never tells disabled a link or a role carrying the attribute, which disables only form controls', () => {
    const found = inventoryOf(`<a href="/help" aria-disabled="false" disabled="false">Help</a><a href="/news" disabled>News</a><div role="button" disabled>Next</div>`);
    expect(found.map((element) => element.disabled)).toEqual([undefined, undefined, undefined]);
  });

  it('tells disabled a link whose aria-disabled says so', () => {
    const found = inventoryOf(`<a href="/orders" aria-disabled="true">Orders</a><a href="/cart" aria-disabled="false">Cart</a>`);
    expect(found.map((element) => element.disabled)).toEqual([true, undefined]);
  });

  it('keeps the test id the corpus can designate the element by', () => {
    expect(inventoryOf(`<button data-testid="new-task">New task</button>`)[0]!.testId).toBe('new-task');
  });

  it('gives the same structure to the copies of an action in repeated rows, whatever their data or column', () => {
    const found = inventoryOf(BOARD);
    const edits = found.filter((element) => element.name.startsWith('Edit'));
    const deletes = found.filter((element) => element.name === 'Delete');

    expect(new Set(edits.map((element) => element.structure)).size).toBe(1);
    expect(new Set(deletes.map((element) => element.structure)).size).toBe(1);
    expect(edits[0]!.structure).not.toBe(deletes[0]!.structure);
    expect(found.every((element) => element.rows !== undefined)).toBe(true);
  });

  it('keeps its structure for the only copy on screen, parted from no other', () => {
    const alone = inventoryOf(`<div class="column"><h2>Done</h2><ul><li class="card"><span>Write tests</span><button aria-label="Edit Write tests">✎</button><button>Delete</button></li></ul></div>`);
    const board = inventoryOf(BOARD);
    expect(alone[0]!.structure).toBe(board[0]!.structure);
    expect(alone.map(partedAs)).toEqual(['apart', 'apart']);
  });

  it('takes a list of distinct commands, each item showing only its action, for the entries of a menu', () => {
    const found = inventoryOf(`<ul><li class="item"><a href="/a">Board</a></li><li class="item"><a href="/b">Settings</a></li></ul>`);
    expect(found.map(partedAs)).toEqual(['entry', 'entry']);
  });

  it('takes for the entries of a menu the items whose link holds an icon', () => {
    const found = inventoryOf(`<nav><ul><li><a href="/catalog"><i class="icon"></i>Catalog</a></li><li><a href="/orders"><i class="icon"></i>My orders</a></li></ul></nav>`);
    expect(found.map(partedAs)).toEqual(['entry', 'entry']);
  });

  it('takes for rows of a list the items showing data beside their action', () => {
    const found = inventoryOf(`<ul><li><span>Desk lamp</span><a href="/products/1">View</a></li><li><span>Chair</span><a href="/products/2">View</a></li></ul>`);
    expect(found.map(partedAs)).toEqual(['rows', 'rows']);
  });

  it('parts the first buttons of two blocks of a row as blocks of that row, and each of them from its copy in the other row as rows', () => {
    const line = (product: string) =>
      `<li class="line"><span>${product}</span><div class="stepper"><button>Decrease</button><button>Increase</button></div>` +
      `<div class="line-actions"><button>Save for later</button><button>Remove</button></div></li>`;
    const found = inventoryOf(`<ul>${line('Desk lamp')}${line('Floor lamp')}</ul>`);
    const [decrease, , save] = found;
    const blockOf = (element: Adapters.ReplayInteractive) => element.chain!.split('.')[element.cells![0]!];

    expect(decrease!.structure).toBe(save!.structure);
    expect([partedAs(decrease!), partedAs(save!)]).toEqual(['rows+cells', 'rows+cells']);
    expect(blockOf(decrease!)).not.toBe(blockOf(save!));
  });

  it('tells two elements of the same tag apart by their rank', () => {
    const [first, second] = inventoryOf(`<div><button>Help</button><button>Save</button></div>`);
    expect(first!.structure).not.toBe(second!.structure);
  });

  it('marks the element the gesture lands on, even through one of its parts', () => {
    const found = inventoryOf(`<button><span id="inner">Save</span></button><button>Cancel</button>`, '#inner');
    expect(found.map((element) => element.acted)).toEqual([true, undefined]);
  });

  it('marks only the element a gesture on its label reaches', () => {
    const found = inventoryOf(`<label id="done"><input type="checkbox"> Done</label><button>Save</button>`, '#done');
    expect(found.map((element) => element.acted)).toEqual([true, undefined]);
  });

  describe('a gesture on an element that holds one action', () => {
    // Each element stands where its `data-box` says: left, top, width, height.
    const boxed = (element: Element) => {
      const [x, y, width, height] = (element.getAttribute('data-box') ?? '0 0 0 0').split(' ').map(Number);
      return { box: { x, y, width, height } };
    };
    const actedIn = (html: string, target: string) => {
      document.body.innerHTML = html;
      return inventory(document, () => true, boxed, document.querySelector(target)).map((element) => element.acted);
    };

    it('reaches that action when the point of the gesture, the centre of its target, stands in it', () => {
      expect(actedIn(`<div id="frame" data-box="0 0 100 30"><button data-box="10 5 80 20">Save</button></div>`, '#frame')).toEqual([true]);
    });

    it('reaches nothing when the gesture falls beside that action, a banner clicked far from its cross', () => {
      expect(actedIn(`<div id="banner" data-box="0 0 1280 34">Free delivery <button data-box="1247 7 21 21">Close</button></div>`, '#banner')).toEqual([undefined]);
    });

    it('reaches the control whose label, beside it, the gesture falls on', () => {
      expect(actedIn(`<div id="row" data-box="0 0 600 20"><input type="checkbox" id="remember" data-box="0 3 13 13"><label for="remember" data-box="20 0 580 20">Remember this choice</label></div>`, '#row')).toEqual([true]);
    });

    it('reaches the control of the label the gesture falls on, inside the element clicked', () => {
      expect(actedIn(`<div id="row" data-box="0 0 600 20"><label data-box="0 0 600 20"><input type="checkbox" data-box="0 3 13 13"> Keep the draft</label></div>`, '#row')).toEqual([true]);
    });

    it('reaches the control of a label wherever the gesture falls on its text', () => {
      expect(actedIn(`<label id="keep" data-box="0 0 600 20"><input type="checkbox" data-box="0 3 13 13"> Keep the draft</label>`, '#keep')).toEqual([true]);
    });
  });

  describe('for a key pressed, the element that has the focus', () => {
    const pressedOn = (html: string, focused: string) => {
      document.body.innerHTML = html;
      return inventory(document, () => true, () => ({}), null, undefined, undefined, document.querySelector(focused)).map((element) => element.acted);
    };

    it('is the element the key acts on', () => {
      expect(pressedOn(`<a href="/catalog">Catalog</a><button>Save</button>`, 'a')).toEqual([true, undefined]);
    });

    it('is no element when only the page has the focus', () => {
      expect(pressedOn(`<button>Save</button>`, 'body')).toEqual([undefined]);
    });

    it('is not the lone element of a focused container: the key acts on the container', () => {
      expect(pressedOn(`<div role="dialog" tabindex="-1"><button>Close</button></div>`, '[role="dialog"]')).toEqual([undefined]);
    });
  });

  it('caps the inventory of a page that lists too much', () => {
    const many = Array.from({ length: MAX_INTERACTIVES + 50 }, (_, index) => `<button>b${index}</button>`).join('');
    expect(inventoryOf(many)).toHaveLength(MAX_INTERACTIVES);
  });

  it('tells the screen that its inventory was cut, and nothing of a screen it listed whole', () => {
    const screenOf = (count: number) => {
      document.body.innerHTML = Array.from({ length: count }, (_, index) => `<button>b${index}</button>`).join('');
      const screen: { cut?: true } = {};
      inventory(document, () => true, () => ({}), null, undefined, undefined, null, null, undefined, screen);
      return screen;
    };

    expect([screenOf(MAX_INTERACTIVES + 1), screenOf(MAX_INTERACTIVES)]).toEqual([{ cut: true }, {}]);
  });
});

describe('a control the page hides, acted on through what the user clicks', () => {
  const STARS = `<div role="radiogroup" aria-label="Rating">
    <input type="radio" name="rating" value="1" aria-label="1 star" data-invisible><span class="star" data-value="1">★</span>
    <input type="radio" name="rating" value="2" aria-label="2 stars" data-invisible><span class="star" data-value="2">★</span>
  </div><button>Send</button>`;
  const boxed = (element: Element) => ({ box: { width: element.classList.contains('star') ? 20 : 0 } });

  function actedThroughTheStar(): Adapters.ReplayInteractive[] {
    document.body.innerHTML = STARS;
    const radio = document.querySelector('input[value="2"]');
    const star = document.querySelector('.star[data-value="2"]');
    return inventory(document, (element) => !element.hasAttribute('data-invisible'), boxed, radio, undefined, undefined, null, star);
  }

  it('is listed where it stands in the page, acted on', () => {
    expect(actedThroughTheStar().map((element) => [element.name, element.acted === true])).toEqual([
      ['2 stars', true],
      ['Send', false],
    ]);
  });

  it('is boxed by what was clicked, its own box being empty', () => {
    expect((actedThroughTheStar()[0] as { box?: { width: number } }).box).toEqual({ width: 20 });
  });

  it('is not listed when nothing was clicked for it', () => {
    document.body.innerHTML = STARS;

    expect(inventory(document, (element) => !element.hasAttribute('data-invisible'), boxed, null).map((element) => element.name)).toEqual(['Send']);
  });
});
