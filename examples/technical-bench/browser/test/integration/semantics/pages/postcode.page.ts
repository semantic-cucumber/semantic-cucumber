import { UI } from '@semantic-cucumber/cucumber';

/** A field whose message the page shows without linking it to the field: the page declares where it is. */
export const PostcodePage = UI.page({
  route: '/postcode',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Checking a postcode',
  elements: {
    postcode: UI.components.textbox('Postcode', { error: UI.by.testId('postcode-error'), description: 'The postcode typed, and why it is refused' }),
    check: UI.components.button('Check'),
  },
});
