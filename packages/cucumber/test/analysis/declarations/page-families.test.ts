import { describe, expect, it } from 'vitest';
import { readPageFamilies } from '../../../src/analysis/declarations/page-families';
import { Kind, KIND_ICON } from '../../../src/runtime/front/pages';

describe('readPageFamilies', () => {
  it('gives each element the icon of its kind, as the runtime does, a textbox included', () => {
    const source = `const SignUpPage = UI.page({ route: '/sign-up', access: 'public', description: 'S', elements: { email: UI.components.textbox('E-mail') } });`;

    expect(readPageFamilies(source).map((family) => [family.variable, family.icon])).toEqual([['SignUpPage.email', KIND_ICON[Kind.TEXTBOX]]]);
  });

  it('gives a checkbox the icon of its kind, as the runtime does', () => {
    const source = `const CartPage = UI.page({ route: '/cart', access: 'public', description: 'C', elements: { giftWrap: UI.components.checkbox('Gift wrapping') } });`;

    expect(readPageFamilies(source).map((family) => [family.variable, family.icon])).toEqual([['CartPage.giftWrap', KIND_ICON[Kind.CHECKBOX]]]);
  });

  it('gives a radio group the icon of its kind, as the runtime does', () => {
    const source = `const ProductPage = UI.page({ route: '/products/:sku', access: 'public', description: 'P', elements: { rating: UI.components.radioGroup('Your rating') } });`;

    expect(readPageFamilies(source).map((family) => [family.variable, family.icon])).toEqual([['ProductPage.rating', KIND_ICON[Kind.RADIOGROUP]]]);
  });

  it('files a layout’s toaster under the ui family', () => {
    const source = `
      const Layout = UI.layout({
        description: 'Chrome',
        elements: { toasts: UI.components.toaster(UI.by.css('.toast')) },
      });`;

    expect(readPageFamilies(source)).toEqual([
      {
        variable: 'Layout.toasts',
        system: 'dom:layout::toasts',
        family: 'ui',
        label: 'toasts',
        icon: '🔔',
        outbound: false,
      },
      {
        variable: 'Layout.toasts.shown',
        system: 'dom:layout::toasts',
        family: 'ui',
        label: 'toasts',
        icon: '🔔',
        outbound: false,
      },
      {
        variable: 'Layout.toasts.visible',
        system: 'dom:layout::toasts',
        family: 'ui',
        label: 'toasts',
        icon: '🔔',
        outbound: false,
      },
    ]);
  });

  it('ties a toaster’s `shown` reading to the same element', () => {
    const source = `const Layout = UI.layout({ description: 'C', elements: { toasts: UI.components.toaster(UI.by.css('.toast')) } });`;

    expect(readPageFamilies(source).map((family) => [family.variable, family.system])).toEqual([
      ['Layout.toasts', 'dom:layout::toasts'],
      ['Layout.toasts.shown', 'dom:layout::toasts'],
      ['Layout.toasts.visible', 'dom:layout::toasts'],
    ]);
  });

  // 105: what a toaster shows now is also read as `.visible`, `shown` becoming the verb of what appeared.
  it('also ties a toaster’s `visible` reading to the same element', () => {
    const source = `const Layout = UI.layout({ description: 'C', elements: { toasts: UI.components.toaster(UI.by.css('.toast')) } });`;

    expect(readPageFamilies(source).map((family) => [family.variable, family.system])).toContainEqual(['Layout.toasts.visible', 'dom:layout::toasts']);
  });

  // The effect is linked by the name the sentence writes, hence the route prefix.
  it('prefixes a page’s subject with its route', () => {
    const source = `
      const WarehouseDetail = UI.page({
        route: '/warehouse/:warehouseId',
        access: 'public',
        description: 'Détail',
        elements: { products: UI.components.section(UI.by.css('.products')) },
      });`;

    expect(readPageFamilies(source)[0]).toMatchObject({
      variable: 'WarehouseDetail.products',
      system: 'dom:/warehouse/:warehouseId::products',
      family: 'ui',
      icon: '▤',
    });
  });

  it('reads several selectors of one page', () => {
    const source = `
      const Layout = UI.layout({
        description: 'Chrome',
        elements: {
          toasts: UI.components.toaster(UI.by.css('.toast')),
          modal: UI.components.dialog(UI.by.role('dialog')),
        },
      });`;

    expect(readPageFamilies(source).map((family) => family.variable)).toEqual([
      'Layout.toasts',
      'Layout.toasts.shown',
      'Layout.toasts.visible',
      'Layout.modal',
    ]);
  });

  it('sees nothing in a source without a page', () => {
    expect(readPageFamilies('const x = 1;')).toEqual([]);
  });

  // A page is no system: the route a Then reads is the browser's, whatever the role of the page reached.
  it.each([
    ['a refusal page', 'role: PageRole.FORBIDDEN,'],
    ['a content page (the default)', "access: 'public',"],
  ])('reads %s as the selectors it declares', (_page, roleOrAccess) => {
    const source = `
      const TasksPage = UI.page({
        route: '/tasks',
        ${roleOrAccess}
        description: 'Le tableau',
        elements: { board: UI.components.section(UI.by.css('.board')) },
      });`;

    expect(readPageFamilies(source).map((family) => family.variable)).toEqual(['TasksPage.board']);
  });
});
