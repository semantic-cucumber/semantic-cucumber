import { key, Systems } from '@semantic-cucumber/system';

/** What the shelf remembers of a visitor's choice, in the browser. */
export const benchStorage = Systems.BrowserStorage.create({
  name: 'storage:bench',
  area: 'local',
  keys: { choice: key<string>('bench-choice', { format: 'text' }) },
});
