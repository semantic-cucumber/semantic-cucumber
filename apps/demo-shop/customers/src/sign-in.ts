import type { AccountStore, Customer } from './customer.ts';
import { verifyPassword } from './passwords.ts';

export const MAXIMUM_FAILED_LOGINS = 5;
export const LOCK_DURATION_MS = 15 * 60 * 1000;

export interface SignInRequest {
  readonly email: string;
  readonly password: string;
}

export type ParsedSignIn = { readonly request: SignInRequest } | { readonly error: string };

export function parseSignIn(body: unknown): ParsedSignIn {
  if (typeof body !== 'object' || body === null) return { error: 'The credentials must be a JSON object.' };
  const { email, password } = body as Record<string, unknown>;
  if (typeof email !== 'string' || typeof password !== 'string') return { error: 'email and password are required.' };
  return { request: { email: email.toLowerCase(), password } };
}

export type SignInOutcome =
  | { readonly outcome: 'SIGNED_IN'; readonly customer: Customer }
  | { readonly outcome: 'REJECTED' }
  | { readonly outcome: 'LOCKED' };

export interface SignInDependencies {
  readonly accounts: AccountStore;
  readonly now: () => number;
}

// A locked account refuses even the right password: otherwise the lock would only slow down a guess that
// happens to succeed. An unknown or deleted account is rejected like a wrong password, so the answer never tells
// which e-mails have an account.
export async function signIn(request: SignInRequest, dependencies: SignInDependencies): Promise<SignInOutcome> {
  const customer = await dependencies.accounts.findByEmail(request.email);
  if (customer === undefined || customer.status === 'DELETED') return { outcome: 'REJECTED' };

  const now = dependencies.now();
  if (customer.lockedUntil !== null && now < customer.lockedUntil) return { outcome: 'LOCKED' };

  if (!verifyPassword(request.password, customer.passwordHash)) {
    await recordFailure(customer, now, dependencies.accounts);
    return { outcome: 'REJECTED' };
  }

  if (customer.failedLogins > 0 || customer.lockedUntil !== null) {
    await dependencies.accounts.recordLoginFailures(customer.id, 0, null);
  }
  return { outcome: 'SIGNED_IN', customer };
}

// The count starts again once the account locks: after the lock, the customer gets a full series of tries.
async function recordFailure(customer: Customer, now: number, accounts: AccountStore): Promise<void> {
  const failedLogins = customer.failedLogins + 1;
  if (failedLogins >= MAXIMUM_FAILED_LOGINS) await accounts.recordLoginFailures(customer.id, 0, now + LOCK_DURATION_MS);
  else await accounts.recordLoginFailures(customer.id, failedLogins, null);
}
