import { UI } from '@semantic-cucumber/cucumber';

/** The notes, declared shown in an element the screen does not hold: its board is `.notes-board`. */
export const MisplacedPage = UI.page({
  route: '/misplaced',
  scope: UI.by.css('.note-board'),
  access: 'public',
  description: 'The notes, whose scope names no element of the screen',
  elements: {
    heading: UI.components.element(UI.by.testId('notes'), { description: 'The heading of the notes' }),
  },
});

/** The drafts: a notice with one button at its edge, a frame the size of its button, a label around its box. */
export const DraftsPage = UI.page({
  route: '/drafts',
  scope: UI.by.css('.drafts'),
  access: 'public',
  description: 'The drafts',
  elements: {
    heading: UI.components.element(UI.by.testId('drafts'), { description: 'The heading of the drafts' }),
    notice: UI.by.css('.notice'),
    saveFrame: UI.by.css('.save-frame'),
    keepLabel: UI.by.css('.keep'),
    rememberRow: UI.by.css('.remember'),
  },
});

/** A list longer than the inventory keeps, and a button no screen shows. */
export const CrowdPage = UI.page({
  route: '/crowd',
  scope: UI.by.css('.crowd'),
  access: 'public',
  description: 'The crowd',
  elements: {
    heading: UI.components.element(UI.by.testId('crowd'), { description: 'The heading of the crowd' }),
    clearTheRoom: UI.components.button('Clear the room', { description: 'A button no screen shows' }),
  },
});

/** A web component whose buttons stand in a shadow root, beside a plain button. */
export const WidgetsPage = UI.page({
  route: '/widgets',
  scope: UI.by.css('.widgets'),
  access: 'public',
  description: 'The widgets',
  elements: {
    rated: UI.components.element(UI.by.testId('rated'), { description: 'What the rating says once given' }),
    rateFive: UI.components.button('Rate five'),
  },
});
