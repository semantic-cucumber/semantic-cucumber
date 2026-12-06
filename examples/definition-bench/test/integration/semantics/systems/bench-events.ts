import { Systems, topic } from '@semantic-cucumber/system';

export type Announcement = { id: string };

/** What the service publishes. */
export const benchEvents = Systems.MessageBus.create({
  name: 'bus:bench',
  topics: { announcements: topic<Announcement>('announcements') },
});
