import { beforeEach, describe, expect, it } from 'vitest';
import { UI } from '../../../src/runtime/front/pages';
import { declaredContainers, declaredTargets, forgetDeclaredSelectors } from '../../../src/runtime/front/elements/declared-containers';

describe('the containers the pages declare', () => {
  beforeEach(() => forgetDeclaredSelectors());

  it('are the rows of a list holding actions, and a dialog found by its test id holding its confirm, as CSS', () => {
    UI.components.list(UI.by.css('li.order'), { fields: { number: '.number' }, actions: { cancel: 'Cancel' } });
    UI.components.dialog(UI.by.testId('cancel-dialog'), { confirm: 'Yes, cancel it' });

    expect(declaredContainers()).toEqual(['li.order', '[data-testid="cancel-dialog"]']);
  });

  // Rendered apart from the page, a dialog holds what its page owns: the browser alone tells what stands in it.
  it('are also a dialog found by CSS that names no action of its own', () => {
    UI.components.dialog(UI.by.css('.address-dialog'));

    expect(declaredContainers()).toEqual(['.address-dialog']);
  });

  it('are also a tab bar and the trigger of a menu, whose choices they declare, as CSS', () => {
    UI.components.tabs(UI.by.css('header nav'), { tab: 'link' });
    UI.components.menu(UI.by.testId('signed-in-as'));

    expect(declaredContainers()).toEqual(['header nav', '[data-testid="signed-in-as"]']);
  });

  it('leave out a container its role and name find, which the inventory compares itself, and an element holding no action', () => {
    UI.components.dialog('Cancel this order?', { confirm: 'Yes, cancel it' });
    UI.components.list(UI.by.css('li.product'));

    expect(declaredContainers()).toEqual([]);
  });
});

describe('the targets the pages declare by CSS', () => {
  beforeEach(() => forgetDeclaredSelectors());

  it('are the actions of a row, the actions of a dialog and the targets of a page, apart from the containers', () => {
    UI.components.list(UI.by.css('li.order'), { fields: { number: '.number' }, actions: { count: UI.by.css('.count'), cancel: 'Cancel' } });
    UI.components.dialog(UI.by.testId('archive'), { confirm: UI.by.css('.archive-it') });
    UI.page({ route: '/orders', scope: UI.by.css('main'), access: 'public', description: 'Orders', elements: { help: UI.components.link('Help'), search: UI.by.css('#search') } });

    expect(declaredTargets()).toEqual(['.count', '.archive-it', '#search']);
    expect(declaredContainers()).toEqual(['li.order', '[data-testid="archive"]']);
  });

  it('are also the trigger of a menu and of a disclosure, which are actions', () => {
    UI.components.menu(UI.by.css('button.account'));
    UI.components.disclosure(UI.by.css('button.more'));

    expect(declaredTargets()).toEqual(['button.account', 'button.more']);
  });

  it('leave out what a region reads, which declares no action', () => {
    UI.components.element(UI.by.css('header nav'));
    UI.components.list(UI.by.css('button.chip'));

    expect(declaredTargets()).toEqual([]);
  });
});
