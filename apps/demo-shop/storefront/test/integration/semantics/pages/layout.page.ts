import { UI } from '@semantic-cucumber/cucumber';

// A toast is projected to its status and text, never its markup.
const toastFact = (element: Element) => ({
  status: element.classList.contains('success') ? 'success' : element.classList.contains('error') ? 'error' : 'info',
  text: element.querySelector('.text')?.textContent?.trim() ?? '',
});

export const Layout = UI.layout({
  description: 'The storefront chrome',
  scope: [UI.by.css('.promo'), UI.by.css('header'), UI.by.css('footer'), UI.by.css('app-toaster')],
  elements: {
    toasts: UI.components.toaster(UI.by.css('app-toaster .toast'), { data: toastFact, description: 'The toaster' }),
    tabs: UI.components.tabs(UI.by.css('header nav'), { tab: 'link', description: 'The main navigation' }),
    identity: UI.components.element(UI.by.testId('signed-in-as'), { description: 'Who is signed in' }),
    accountMenu: UI.components.menu(UI.by.testId('signed-in-as'), { description: 'The menu of the account' }),
    accountMenuEntries: UI.components.list(UI.by.css('#account-menu [role="menuitem"]'), { description: 'What the account menu offers' }),
    deliveryOffer: UI.components.element(UI.by.css('.promo'), { description: 'The free delivery offer above every page' }),
    navigation: UI.components.element(UI.by.css('header nav'), { description: 'The tabs of the shop' }),
    menuButton: UI.components.element(UI.by.css('.menu-toggle'), { description: 'The button the tabs fold behind on a phone' }),
    closeDeliveryOffer: UI.components.button('Close the delivery offer'),
    openMenu: UI.components.button('Menu'),
  },
});
