import type { Address } from '../customers-api';
import { nextId } from './database';
import { json, refused, type DemoCall, type DemoResponse, type DemoService } from './http';
import { accountOf, tokenFor } from './tokens';

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

function signIn({ request, database }: DemoCall): DemoResponse {
  const { email, password } = (request.body ?? {}) as { email?: unknown; password?: unknown };
  const account = database.accounts.find((candidate) => candidate.email === text(email).toLowerCase());
  if (account === undefined || account.password !== password) return refused(401, 'Wrong e-mail or password.');
  return json(200, { token: tokenFor(account) });
}

function myProfile({ request, database }: DemoCall): DemoResponse {
  const account = accountOf(database, request.token);
  if (account === null) return refused(401, 'Sign in first.');
  return json(200, { id: account.id, email: account.email, name: account.name, addresses: account.addresses });
}

function addAddress({ request, database }: DemoCall): DemoResponse {
  const account = accountOf(database, request.token);
  if (account === null) return refused(401, 'Sign in first.');
  const { line, postalCode, city } = (request.body ?? {}) as Record<string, unknown>;
  if (text(line) === '' || text(postalCode) === '' || text(city) === '') return refused(400, 'An address needs a street, a postal code and a city.');
  // The first address becomes the default one: shipping needs one to deliver.
  const preference: Address['preference'] = account.addresses.length === 0 ? 'DEFAULT' : 'OTHER';
  const address: Address = { id: nextId(database, 'a'), line: text(line), postalCode: text(postalCode), city: text(city), preference };
  account.addresses.push(address);
  return json(201, { id: address.id, preference });
}

function chooseDefault({ request, params, database }: DemoCall): DemoResponse {
  const account = accountOf(database, request.token);
  if (account === null) return refused(401, 'Sign in first.');
  const addressId = params['addressId'];
  if (!account.addresses.some((address) => address.id === addressId)) return refused(404, 'No such address.');
  account.addresses = account.addresses.map((address) => ({ ...address, preference: address.id === addressId ? 'DEFAULT' : 'OTHER' }));
  return json(200, { id: addressId, preference: 'DEFAULT' });
}

function closeAccount({ request, database }: DemoCall): DemoResponse {
  const account = accountOf(database, request.token);
  if (account === null) return refused(401, 'Sign in first.');
  database.accounts = database.accounts.filter((candidate) => candidate !== account);
  return json(204);
}

export const customersService: DemoService = [
  { method: 'POST', pattern: '/sessions', handle: signIn },
  { method: 'GET', pattern: '/customers/me', handle: myProfile },
  { method: 'DELETE', pattern: '/customers/me', handle: closeAccount },
  { method: 'POST', pattern: '/customers/me/addresses', handle: addAddress },
  { method: 'POST', pattern: '/customers/me/addresses/:addressId/default', handle: chooseDefault },
];
