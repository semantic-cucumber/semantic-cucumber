import { UI } from '@semantic-cucumber/cucumber';

/** The club, shown around its tabs: its title and its sign-out button are its own. */
export const ClubPage = UI.page({
  route: '/club',
  scope: UI.by.css('.club'),
  access: 'public',
  description: 'The club',
  elements: {},
});

/** The tab of the events, which declares the sign-out button of the club and two dialogs rendered apart. */
export const ClubEventsPage = UI.page({
  route: '/club/events',
  scope: UI.by.css('.club-tab'),
  access: 'public',
  description: 'The events of the club',
  elements: {
    signOut: UI.components.button('Sign out'),
    exportEvents: UI.components.button('Export the events'),
    booking: UI.components.dialog('Book the event'),
    reminder: UI.components.dialog(UI.by.css('.reminder')),
  },
});

export const ClubProfilePage = UI.page({
  route: '/club/profile',
  scope: UI.by.css('.club-tab'),
  access: 'public',
  description: 'The profile in the club',
  elements: {
    heading: UI.components.element(UI.by.css('.club-tab h2'), { description: 'The heading of the tab' }),
    changePhoto: UI.components.button('Change the photo'),
  },
});

/** The letters, listed beside the letter shown. */
export const LettersPage = UI.page({
  route: '/letters',
  scope: UI.by.css('.letters'),
  access: 'public',
  description: 'The letters',
  elements: {},
});

export const LetterPage = UI.page({
  route: '/letters/:letterId',
  scope: UI.by.css('.letter'),
  access: 'public',
  description: 'A letter',
  elements: {
    title: UI.components.element(UI.by.css('.letter h2'), { description: 'The title of the letter' }),
    answer: UI.components.button('Answer the letter'),
  },
});

/** The lockers, one numbered box shown at a time, at the same place whatever its number. */
export const LockersPage = UI.page({
  route: '/lockers',
  scope: UI.by.css('.lockers'),
  access: 'public',
  description: 'The lockers',
  elements: {
    openLocker: UI.components.button('Open the locker'),
  },
});

/** The storage, two numbered boxes shown together at the place of the box of the lockers. */
export const StoragePage = UI.page({
  route: '/storage',
  scope: UI.by.css('.storage'),
  access: 'public',
  description: 'The storage',
  elements: {
    toTheDepot: UI.components.link('To the depot'),
  },
});
