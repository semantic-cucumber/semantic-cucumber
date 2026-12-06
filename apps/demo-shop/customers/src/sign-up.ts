import type { AccountStore, Customer, CustomerEventPublisher } from './customer.ts';
import { hashPassword } from './passwords.ts';

export interface SignUpRequest {
  readonly email: string;
  readonly name: string;
  readonly password: string;
}

export type ParsedSignUp = { readonly request: SignUpRequest } | { readonly error: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MINIMUM_PASSWORD_LENGTH = 8;

export function parseSignUp(body: unknown): ParsedSignUp {
  if (typeof body !== 'object' || body === null) return { error: 'The account must be a JSON object.' };
  const { email, name, password } = body as Record<string, unknown>;

  if (typeof email !== 'string' || !EMAIL.test(email)) return { error: 'email must be an e-mail address.' };
  if (typeof name !== 'string' || name.trim() === '') return { error: 'name is required.' };
  if (typeof password !== 'string' || password.length < MINIMUM_PASSWORD_LENGTH) {
    return { error: `password must hold at least ${MINIMUM_PASSWORD_LENGTH} characters.` };
  }

  // E-mails compare without case: Alice@… and alice@… are the same person signing up twice.
  return { request: { email: email.toLowerCase(), name: name.trim(), password } };
}

export interface SignUpDependencies {
  readonly accounts: AccountStore;
  readonly events: CustomerEventPublisher;
  readonly newCustomerId: () => string;
}

export type SignUpOutcome = { readonly customer: Customer } | { readonly emailTaken: true };

export async function signUp(request: SignUpRequest, dependencies: SignUpDependencies): Promise<SignUpOutcome> {
  if ((await dependencies.accounts.findByEmail(request.email)) !== undefined) return { emailTaken: true };

  const customer: Customer = {
    id: dependencies.newCustomerId(),
    email: request.email,
    name: request.name,
    passwordHash: hashPassword(request.password),
    status: 'ACTIVE',
    failedLogins: 0,
    lockedUntil: null,
  };
  await dependencies.accounts.insert(customer);
  await dependencies.events.publish({
    type: 'CustomerRegistered',
    payload: { customerId: customer.id, email: customer.email, name: customer.name },
  });
  return { customer };
}
