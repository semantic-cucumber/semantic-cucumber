import { UseCases } from '@semantic-cucumber/cucumber';

export type Session = { token?: string };
export type Profile = { id: string; email: string; name: string };
export type Address = { line: string; postalCode: string; city: string };

export const signUp = UseCases.create({
  description: 'Create an account',
  http: {
    route: { method: 'POST', path: '/customers' },
    access: 'public',
    exec: (http, { email, name, password }: { email: string; name: string; password: string }) => http.call({ body: { email, name, password } }),
  },
});

export const signIn = UseCases.create({
  description: 'Sign in',
  http: {
    route: { method: 'POST', path: '/sessions' },
    access: 'login',
    exec: (http, { email, password }: { email: string; password: string }) => http.call<Session>({ body: { email, password } }),
  },
});

export const readOwnAccount = UseCases.create({
  description: 'Read my account',
  http: {
    route: { method: 'GET', path: '/customers/me' },
    access: 'authenticated',
    exec: (http) => http.call<Profile>(),
  },
});

export const addAddress = UseCases.create({
  description: 'Add a delivery address',
  http: {
    route: { method: 'POST', path: '/customers/me/addresses' },
    access: 'authenticated',
    exec: (http, { line, postalCode, city }: { line: string; postalCode: string; city: string }) => http.call({ body: { line, postalCode, city } }),
  },
});

export const chooseDefaultAddress = UseCases.create({
  description: 'Choose the default address',
  http: {
    route: { method: 'POST', path: '/customers/me/addresses/:id/default' },
    access: 'restricted',
    exec: (http, { addressId }: { addressId: string }) => http.call({ params: { id: addressId } }),
  },
});

export const deleteAccount = UseCases.create({
  description: 'Delete my account',
  http: {
    route: { method: 'DELETE', path: '/customers/me' },
    access: 'authenticated',
    exec: (http) => http.call(),
  },
});

export const readCustomer = UseCases.create({
  description: "Read a customer's account",
  http: {
    route: { method: 'GET', path: '/customers/:id' },
    access: 'restricted',
    exec: (http, { customerId }: { customerId: string }) => http.call<Profile>({ params: { id: customerId } }),
  },
});

export const readDefaultAddress = UseCases.create({
  description: "Read a customer's default address",
  http: {
    route: { method: 'GET', path: '/delivery-addresses/:email' },
    access: 'restricted',
    exec: (http, { email }: { email: string }) => http.call<Address>({ params: { email } }),
  },
});
