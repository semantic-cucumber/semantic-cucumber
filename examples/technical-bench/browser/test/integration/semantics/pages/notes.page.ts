import { UI } from '@semantic-cucumber/cucumber';

/** A save that reloads the whole document before it says so in a toast. */
export const NotesPage = UI.page({
  route: '/notes',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Notes saved by a classic form',
  elements: {
    toasts: UI.components.toaster(UI.by.css('.toasts .toast'), { description: 'What the page says after a save' }),
    unsaved: UI.components.element(UI.by.css('.unsaved'), { description: 'The notice of notes not saved yet' }),
    save: UI.components.button('Save'),
  },
});
