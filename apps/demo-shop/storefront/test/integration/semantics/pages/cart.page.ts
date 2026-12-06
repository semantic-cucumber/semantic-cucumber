import { UI } from '@semantic-cucumber/cucumber';

export const CartPage = UI.page({
  route: '/cart',
  scope: UI.by.css('main'),
  access: 'authenticated',
  description: 'The cart',
  elements: {
    cart: UI.components.section(UI.by.testId('cart'), { fields: { heading: 'h2' }, description: 'The cart' }),
    lines: UI.components.list(UI.by.testId('cart-line'), { fields: { name: '.name', quantity: '.quantity', total: '.line-total' }, description: 'The lines of the cart' }),
    photos: UI.components.list(UI.by.testId('cart-line'), {
      data: (line: Element) => ({
        name: line.querySelector('.name')?.textContent?.trim() ?? '',
        photo: line.querySelector('img.product-photo:not([hidden])')?.getAttribute('src') ?? '',
      }),
      description: 'The photos of the lines',
    }),
    savedForLater: UI.components.list(UI.by.testId('saved-line'), { fields: { name: '.name', quantity: '.quantity-note' }, description: 'What is set aside for later' }),
    total: UI.components.element(UI.by.testId('cart-total'), { fields: { amount: '.amount' }, description: 'The total of the cart' }),
    giftWrapCost: UI.components.element(UI.by.testId('gift-wrap-cost'), { fields: { cost: '.cost' }, description: 'What the gift wrapping costs' }),
    empty: UI.components.element(UI.by.testId('cart-empty'), { description: 'The empty cart notice' }),
    offlineNotice: UI.components.element(UI.by.testId('offline-notice'), { description: 'Why checking out waits' }),
    checkout: UI.components.dialog('Place your order', { confirm: 'Place the order', dismiss: 'Cancel', description: 'The order to place' }),
    deliveryAddress: UI.components.element(UI.by.testId('checkout-address'), { description: 'Where the order goes' }),
    checkOut: UI.components.button('Check out', { description: 'Whether the cart can be checked out' }),
    giftWrap: UI.components.checkbox('Gift wrapping', { description: 'Whether the order is to be gift-wrapped' }),
    cartZone: UI.by.testId('cart-zone'),
    laterZone: UI.by.testId('later-zone'),
  },
});
