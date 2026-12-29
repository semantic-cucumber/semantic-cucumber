import { pushMessage, Systems } from '@semantic-cucumber/system';

export type Alert = { text: string };

/** The alerts the service pushes on its stream of Server-Sent Events. */
export const liveChannel = Systems.PushChannel.create({
  name: 'push:live',
  messages: { alert: pushMessage<Alert>('alert') },
});
