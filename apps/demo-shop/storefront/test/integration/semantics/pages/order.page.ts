import { UI } from '@semantic-cucumber/cucumber';

export const OrderPage = UI.page({
  route: '/orders/:orderId',
  scope: UI.by.css('main'),
  access: 'authenticated',
  description: 'An order',
  elements: {
    order: UI.components.section(UI.by.testId('order'), { fields: { id: '.id', status: '.status' }, description: 'The order' }),
    item: UI.components.element(UI.by.testId('order-item'), (item: Element) => ({
      name: item.querySelector('.name')?.textContent?.trim() ?? '',
      photo: item.querySelector('img.product-photo:not([hidden])')?.getAttribute('src') ?? '',
      amount: item.querySelector('.amount')?.textContent?.trim() ?? '',
    }), { description: 'What was bought' }),
    delivery: UI.components.section(UI.by.testId('shipment'), { fields: { status: '.status', tracking: '.tracking' }, description: 'Its parcel' }),
    tracking: UI.components.list(UI.by.testId('tracking-event'), { description: 'The news of its parcel' }),
    following: UI.components.element(UI.by.testId('parcel-muted'), (note: Element) => ({ text: note.textContent?.trim() ?? '' }), { description: 'Whether its parcel is still followed' }),
    cancelDialog: UI.components.dialog('Cancel this order?', { confirm: 'Yes, cancel it', dismiss: 'Keep it', description: 'The cancellation to confirm' }),
    cancel: UI.components.button('Cancel this order'),
    stopFollowing: UI.components.button('Stop following this parcel'),
  },
});
