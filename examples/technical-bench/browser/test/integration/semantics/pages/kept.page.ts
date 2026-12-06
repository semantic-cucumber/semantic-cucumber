import { UI } from '@semantic-cucumber/cucumber';

/** A page that shows what the browser kept for it when it loaded, and keeps more on a gesture. */
export const KeptPage = UI.page({
  route: '/kept',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'What the browser kept',
  elements: {
    draft: UI.components.element(UI.by.testId('draft'), { description: 'The draft found in the tab' }),
    theme: UI.components.element(UI.by.testId('theme'), { description: 'The theme found in a cookie' }),
    notes: UI.components.element(UI.by.testId('notes'), { description: 'The notes found in the database' }),
    keep: UI.components.button('Keep my work'),
  },
});
