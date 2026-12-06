import { UI } from '@semantic-cucumber/cucumber';

/** Reserved to signed-in members, though the service serves it to anyone. */
export const ArchivePage = UI.page({
  route: '/archive',
  scope: UI.by.css('main'),
  access: 'authenticated',
  description: 'The archived notes',
  elements: {
    archived: UI.components.element(UI.by.css('.archived li'), { description: 'An archived note' }),
  },
});
