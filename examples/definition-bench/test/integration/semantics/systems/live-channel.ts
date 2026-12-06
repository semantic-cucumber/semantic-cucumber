import { message, Systems } from '@semantic-cucumber/system';

export type Ping = { id: string };

/** What the open channel hears. */
export const liveChannel = Systems.PushChannel.create({
  name: 'push:live',
  messages: { ping: message<Ping>('ping') },
});
