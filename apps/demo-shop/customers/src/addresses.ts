import type { Address, AddressStore } from './customer.ts';

export interface AddressRequest {
  readonly line: string;
  readonly postalCode: string;
  readonly city: string;
}

export type ParsedAddress = { readonly request: AddressRequest } | { readonly error: string };

// The shop delivers in France only: a postal code is five digits.
const POSTAL_CODE = /^\d{5}$/;

export function parseAddress(body: unknown): ParsedAddress {
  if (typeof body !== 'object' || body === null) return { error: 'The address must be a JSON object.' };
  const { line, postalCode, city } = body as Record<string, unknown>;

  if (typeof line !== 'string' || line.trim() === '') return { error: 'line is required.' };
  if (typeof postalCode !== 'string' || !POSTAL_CODE.test(postalCode)) return { error: 'postalCode must be five digits.' };
  if (typeof city !== 'string' || city.trim() === '') return { error: 'city is required.' };

  return { request: { line: line.trim(), postalCode, city: city.trim() } };
}

export interface AddressDependencies {
  readonly addresses: AddressStore;
  readonly newAddressId: () => string;
}

// The first address is the default one: a customer with a single address never has to choose it.
export async function addAddress(customerId: string, request: AddressRequest, dependencies: AddressDependencies): Promise<Address> {
  const existing = await dependencies.addresses.addressesOf(customerId);
  const address: Address = {
    id: dependencies.newAddressId(),
    customerId,
    ...request,
    preference: existing.length === 0 ? 'DEFAULT' : 'OTHER',
  };
  await dependencies.addresses.insertAddress(address);
  return address;
}

/** False when the address is not one of the customer's. */
export async function chooseDefaultAddress(customerId: string, addressId: string, addresses: AddressStore): Promise<boolean> {
  const owned = await addresses.addressesOf(customerId);
  if (!owned.some((address) => address.id === addressId)) return false;

  await addresses.makeDefault(customerId, addressId);
  return true;
}

export async function defaultAddressOf(customerId: string, addresses: AddressStore): Promise<Address | undefined> {
  return (await addresses.addressesOf(customerId)).find((address) => address.preference === 'DEFAULT');
}
