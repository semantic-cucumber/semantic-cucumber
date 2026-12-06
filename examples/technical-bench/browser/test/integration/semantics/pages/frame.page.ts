import { UI } from '@semantic-cucumber/cucumber';

/** The frame of the shop, shown in its header and its footer: its menu, a button of the header and its account menu. */
export const Layout = UI.layout({
  description: 'The frame of the shop',
  scope: [UI.by.css('header'), UI.by.css('footer')],
  elements: {
    thanks: UI.components.element(UI.by.testId('thanks'), { description: 'The thanks of the shop, on a screen no page declares' }),
    menu: UI.components.tabs(UI.by.css('header nav'), { tab: 'link', description: 'The menu of the shop' }),
    account: UI.components.menu(UI.by.testId('account'), { description: 'The menu of the account' }),
    clubMenu: UI.components.menu('Club menu', { description: 'The menu of the club, declared by the name of its button' }),
    openMenu: UI.components.button('Menu'),
    printReceipt: UI.components.button('Print the receipt', { description: 'The receipt, offered only on a screen no page declares' }),
  },
});

/** The front desk, where a visitor leaves an e-mail and goes to the newsletter. */
export const FrontDeskPage = UI.page({
  route: '/front-desk',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The front desk',
  elements: {
    toTheNewsletter: UI.components.link('Read the newsletter'),
    email: UI.by.label('E-mail'),
  },
});

/**
 * The newsletter, its own e-mail field elsewhere on the page; the screen it leads to is declared by no page. Its
 * privacy link, declared by CSS, no scenario follows.
 */
export const NewsletterPage = UI.page({
  route: '/newsletter',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The newsletter',
  elements: {
    subscribe: UI.components.link('Subscribe'),
    unsubscribe: UI.components.button('Unsubscribe'),
    subscribeAgain: UI.components.button('Subscribe again', { description: 'A button no screen of the scenarios shows' }),
    privacy: UI.by.css('a.privacy'),
  },
});
