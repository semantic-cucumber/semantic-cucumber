import assert from 'node:assert/strict';

import { MAIL_REQUESTS, sentMails, type SentMail } from '../support/mail-provider';
import { testInfrastructure } from '../support/test-infrastructure';
import { holdsThroughout, waitUntil } from '../support/wait-until';

// The mail follows the consumption of the event, asynchronously.
const MAIL_TIMEOUT_MILLISECONDS = 15_000;

export async function mailsSent(): Promise<SentMail[]> {
  return sentMails(await testInfrastructure().wireMock.requestsMatching(MAIL_REQUESTS));
}

export async function waitForMail(description: string, matches: (mail: SentMail) => boolean): Promise<void> {
  await waitUntil(async () => (await mailsSent()).some(matches), description, MAIL_TIMEOUT_MILLISECONDS);
}

// An ignored event leaves no trace to wait for: the claim is that no such mail shows up for a while.
export async function noMailFor(description: string, matches: (mail: SentMail) => boolean): Promise<void> {
  await holdsThroughout(async () => assert.deepStrictEqual((await mailsSent()).filter(matches), [], description));
}
