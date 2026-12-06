import { callApi, type ApiResult } from './api';

const CUSTOMERS = '/api/customers';

export function signIn(email: string, password: string): Promise<ApiResult<{ token: string }>> {
  return callApi({ method: 'POST', path: `${CUSTOMERS}/sessions`, body: { email, password } });
}

export interface Address {
  readonly id: string;
  readonly line: string;
  readonly postalCode: string;
  readonly city: string;
  readonly preference: 'DEFAULT' | 'OTHER';
}

export interface Profile {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly addresses: readonly Address[];
}

export function myProfile(token: string | null): Promise<ApiResult<Profile>> {
  return callApi({ method: 'GET', path: `${CUSTOMERS}/customers/me`, token });
}

/** shipping delivers to the default address, which customers hands it: the order itself carries none. */
export function defaultAddressOf(profile: Profile): Address | null {
  return profile.addresses.find((address) => address.preference === 'DEFAULT') ?? null;
}

export function formatAddress(address: Address): string {
  return `${address.line}, ${address.postalCode} ${address.city}`;
}

export interface NewAddress {
  readonly line: string;
  readonly postalCode: string;
  readonly city: string;
}

export function addAddress(token: string | null, address: NewAddress): Promise<ApiResult<{ id: string; preference: Address['preference'] }>> {
  return callApi({ method: 'POST', path: `${CUSTOMERS}/customers/me/addresses`, body: address, token });
}

export function makeDefaultAddress(token: string | null, addressId: string): Promise<ApiResult<{ id: string; preference: Address['preference'] }>> {
  return callApi({ method: 'POST', path: `${CUSTOMERS}/customers/me/addresses/${encodeURIComponent(addressId)}/default`, token });
}

export function closeAccount(token: string | null): Promise<ApiResult<undefined>> {
  return callApi({ method: 'DELETE', path: `${CUSTOMERS}/customers/me`, token });
}

/** customers keeps one default: choosing one makes every other address an other one. */
export function withDefault(addresses: readonly Address[], addressId: string): Address[] {
  return addresses.map((address) => ({ ...address, preference: address.id === addressId ? 'DEFAULT' : 'OTHER' }));
}
