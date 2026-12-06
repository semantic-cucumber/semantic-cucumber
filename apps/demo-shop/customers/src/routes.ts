import type { JsonRequest, JsonResponse } from '../../shared/src/json-http-server.ts';
import { claimsOf, signToken, type Claims } from '../../shared/src/tokens.ts';
import { deleteAccount } from './account-deletion.ts';
import { addAddress, chooseDefaultAddress, defaultAddressOf, parseAddress } from './addresses.ts';
import type { AccountStore, Address, AddressStore, Customer, CustomerEventPublisher } from './customer.ts';
import { parseSignIn, signIn } from './sign-in.ts';
import { parseSignUp, signUp } from './sign-up.ts';

export interface CustomersDependencies {
  readonly accounts: AccountStore;
  readonly addresses: AddressStore;
  readonly events: CustomerEventPublisher;
  readonly newCustomerId: () => string;
  readonly newAddressId: () => string;
  readonly now: () => number;
  readonly authSecret: string;
}

/** The right a service needs to read where a customer is delivered. */
export const READ_ADDRESSES_RIGHT = 'read-addresses';

const DEFAULT_ADDRESS_CHOICE = /^\/customers\/me\/addresses\/([^/]+)\/default$/;
const DELIVERY_ADDRESS = /^\/delivery-addresses\/([^/]+)$/;
const CUSTOMER = /^\/customers\/([^/]+)$/;

export async function routeRequest(request: JsonRequest, dependencies: CustomersDependencies): Promise<JsonResponse> {
  const { method, path } = request;
  if (method === 'GET' && path === '/health') return { status: 200, body: { status: 'UP' } };
  if (method === 'POST' && path === '/customers') return register(request, dependencies);
  if (method === 'POST' && path === '/sessions') return openSession(request, dependencies);
  if (path === '/customers/me') {
    if (method === 'GET') return showProfile(request, dependencies);
    if (method === 'DELETE') return closeAccount(request, dependencies);
  }
  if (method === 'POST' && path === '/customers/me/addresses') return recordAddress(request, dependencies);

  const choice = method === 'POST' ? DEFAULT_ADDRESS_CHOICE.exec(path) : null;
  if (choice) return chooseDefault(request, dependencies, choice[1]);
  const delivery = method === 'GET' ? DELIVERY_ADDRESS.exec(path) : null;
  if (delivery) return showDeliveryAddress(request, dependencies, decodeURIComponent(delivery[1]));
  const customer = method === 'GET' ? CUSTOMER.exec(path) : null;
  if (customer) return showCustomer(request, dependencies, customer[1]);

  return { status: 404, body: { error: `No route for ${method} ${path}.` } };
}

async function register(request: JsonRequest, dependencies: CustomersDependencies): Promise<JsonResponse> {
  const parsed = parseSignUp(request.body);
  if ('error' in parsed) return { status: 400, body: { error: parsed.error } };

  const outcome = await signUp(parsed.request, dependencies);
  if ('emailTaken' in outcome) return { status: 409, body: { error: 'An account already uses this e-mail.' } };
  return { status: 201, body: { id: outcome.customer.id } };
}

async function openSession(request: JsonRequest, dependencies: CustomersDependencies): Promise<JsonResponse> {
  const parsed = parseSignIn(request.body);
  if ('error' in parsed) return { status: 400, body: { error: parsed.error } };

  const outcome = await signIn(parsed.request, dependencies);
  if (outcome.outcome === 'LOCKED') return { status: 429, body: { error: 'Too many failed attempts: try again later.' } };
  if (outcome.outcome === 'REJECTED') return { status: 401, body: { error: 'Wrong e-mail or password.' } };

  const token = signToken({ kind: 'customer', sub: outcome.customer.email }, dependencies.authSecret);
  return { status: 200, body: { token } };
}

async function showProfile(request: JsonRequest, dependencies: CustomersDependencies): Promise<JsonResponse> {
  const signedIn = await signedInCustomer(request, dependencies);
  if ('refusal' in signedIn) return signedIn.refusal;
  const { customer } = signedIn;
  return { status: 200, body: await profileOf(customer, dependencies.addresses) };
}

async function closeAccount(request: JsonRequest, dependencies: CustomersDependencies): Promise<JsonResponse> {
  const signedIn = await signedInCustomer(request, dependencies);
  if ('refusal' in signedIn) return signedIn.refusal;
  const { customer } = signedIn;

  await deleteAccount(customer, dependencies);
  return { status: 204, body: undefined };
}

async function recordAddress(request: JsonRequest, dependencies: CustomersDependencies): Promise<JsonResponse> {
  const signedIn = await signedInCustomer(request, dependencies);
  if ('refusal' in signedIn) return signedIn.refusal;
  const { customer } = signedIn;

  const parsed = parseAddress(request.body);
  if ('error' in parsed) return { status: 400, body: { error: parsed.error } };

  const address = await addAddress(customer.id, parsed.request, dependencies);
  return { status: 201, body: { id: address.id, preference: address.preference } };
}

async function chooseDefault(request: JsonRequest, dependencies: CustomersDependencies, addressId: string): Promise<JsonResponse> {
  const signedIn = await signedInCustomer(request, dependencies);
  if ('refusal' in signedIn) return signedIn.refusal;
  const { customer } = signedIn;

  if (!(await chooseDefaultAddress(customer.id, addressId, dependencies.addresses))) {
    return { status: 404, body: { error: `No address ${addressId} in your account.` } };
  }
  return { status: 200, body: { id: addressId, preference: 'DEFAULT' } };
}

// Support reads any account; a customer only their own, and is refused another one whether it exists or not.
async function showCustomer(request: JsonRequest, dependencies: CustomersDependencies, customerId: string): Promise<JsonResponse> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims === undefined) return { status: 401, body: { error: 'Signing in is required.' } };

  if (claims.kind === 'customer') {
    const own = await activeCustomerWithEmail(claims.sub, dependencies.accounts);
    if (own?.id !== customerId) return { status: 403, body: { error: 'Not allowed on this account.' } };
  } else if (claims.kind !== 'support') {
    return { status: 403, body: { error: 'Only support and the customer read an account.' } };
  }

  const customer = await dependencies.accounts.findById(customerId);
  if (customer === undefined || customer.status === 'DELETED') return { status: 404, body: { error: `No customer ${customerId}.` } };
  return { status: 200, body: await profileOf(customer, dependencies.addresses) };
}

// Asked by e-mail: it is what the other services know of a customer, the events and the tokens naming them by it.
async function showDeliveryAddress(request: JsonRequest, dependencies: CustomersDependencies, email: string): Promise<JsonResponse> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims === undefined) return { status: 401, body: { error: 'A service token is required.' } };
  if (!mayReadAddresses(claims)) return { status: 403, body: { error: `The ${READ_ADDRESSES_RIGHT} right is required.` } };

  const customer = await activeCustomerWithEmail(email, dependencies.accounts);
  const address = customer === undefined ? undefined : await defaultAddressOf(customer.id, dependencies.addresses);
  if (address === undefined) return { status: 404, body: { error: `No default address for ${email}.` } };
  return { status: 200, body: addressView(address) };
}

function mayReadAddresses(claims: Claims): boolean {
  return claims.kind === 'service' && claims.rights.includes(READ_ADDRESSES_RIGHT);
}

const SIGN_IN_REQUIRED: JsonResponse = { status: 401, body: { error: 'A signed-in customer is required.' } };

// The token names the customer by e-mail: a deleted account no longer has that e-mail, so its old tokens stop working.
async function signedInCustomer(
  request: JsonRequest,
  dependencies: CustomersDependencies,
): Promise<{ readonly customer: Customer } | { readonly refusal: JsonResponse }> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims?.kind !== 'customer') return { refusal: SIGN_IN_REQUIRED };

  const customer = await activeCustomerWithEmail(claims.sub, dependencies.accounts);
  return customer === undefined ? { refusal: SIGN_IN_REQUIRED } : { customer };
}

async function activeCustomerWithEmail(email: string, accounts: AccountStore): Promise<Customer | undefined> {
  const customer = await accounts.findByEmail(email);
  return customer?.status === 'ACTIVE' ? customer : undefined;
}

async function profileOf(customer: Customer, addresses: AddressStore) {
  return {
    id: customer.id,
    email: customer.email,
    name: customer.name,
    addresses: (await addresses.addressesOf(customer.id)).map(addressView),
  };
}

function addressView(address: Address) {
  return { id: address.id, line: address.line, postalCode: address.postalCode, city: address.city, preference: address.preference };
}
