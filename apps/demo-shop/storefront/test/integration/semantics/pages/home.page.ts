import { UI } from '@semantic-cucumber/cucumber';

export const HomePage = UI.page({
  route: '/',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The home page',
  elements: {
    hero: UI.components.section(UI.by.testId('home'), { fields: { heading: 'h2' }, description: 'What the shop offers' }),
    recentlyViewed: UI.components.list(UI.by.css('[data-testid="recently-viewed"] li'), {
      data: (item: Element) => ({ name: item.textContent?.trim() ?? '' }),
      description: 'What the visitor viewed during the visit',
    }),
    browse: UI.components.link('Browse the catalog'),
    signIn: UI.components.link('I have an account'),
  },
});
