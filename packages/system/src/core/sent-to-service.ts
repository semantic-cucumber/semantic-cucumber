import { channel } from 'node:diagnostics_channel';

/** A message a step of the suite sent to the service under test: on its push channel, or on a bus. */
export type SentToService =
  | { readonly kind: 'push'; readonly subject: string; readonly body: unknown }
  | { readonly kind: 'bus'; readonly topic: string; readonly payload: unknown };

/** The channel every driver announces its sends on: whoever measures the run listens, a driver never knows who. */
export const SENT_TO_SERVICE_CHANNEL = 'semantic-cucumber:sent-to-service';

const sentToService = channel(SENT_TO_SERVICE_CHANNEL);

export function announceSentToService(sent: SentToService): void {
  if (sentToService.hasSubscribers) sentToService.publish(sent);
}
