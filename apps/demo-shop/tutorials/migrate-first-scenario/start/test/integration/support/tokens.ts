import { createHmac } from 'node:crypto';

import { environment } from './environment';

export function customerToken(email: string): string {
  const unsigned = `${base64Url({ alg: 'HS256', typ: 'JWT' })}.${base64Url({ kind: 'customer', sub: email })}`;
  return `${unsigned}.${createHmac('sha256', environment.authSecret).update(unsigned).digest('base64url')}`;
}

function base64Url(value: object): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}
