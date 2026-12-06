import type { RecordedRequest } from './wiremock';

export type SentMail = { recipient: string; kind: string; fields: Record<string, string | number> };

export const MAIL_PROVIDER_STUB = 'mail-provider-send';

/** The mail provider accepts every mail: the suite reads what was sent in WireMock's journal. */
export const MAIL_PROVIDER_MAPPING = {
  name: MAIL_PROVIDER_STUB,
  request: { method: 'POST', urlPath: '/mailer/v1/messages' },
  response: { status: 202, headers: { 'Content-Type': 'application/json' }, jsonBody: {} },
};

export const MAIL_REQUESTS = { method: 'POST', urlPath: '/mailer/v1/messages' };

export function sentMails(requests: readonly RecordedRequest[]): SentMail[] {
  return requests.map((request) => JSON.parse(request.body) as SentMail);
}
