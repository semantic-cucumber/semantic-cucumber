import { UseCases } from '@semantic-cucumber/cucumber';

/** The header that asks the service to answer without producing the effect: the scenario that checks it did not happen. */
const withholding = (withheld: boolean): Record<string, string> => (withheld ? { 'x-bench-withhold': 'true' } : {});
/** The header that asks the service to answer at once and produce the effect after: a check that reads too early misses it. */
const lateness = (late: boolean): Record<string, string> => (late ? { 'x-bench-late': 'true' } : {});

export const createItem = UseCases.create({
  description: 'Create an item',
  http: {
    route: { method: 'POST', path: '/items' },
    access: 'public',
    exec: (http, { id, name, withheld = false }: { id: string; name: string; withheld?: boolean }) => http.call({ body: { id, name }, headers: withholding(withheld) }),
  },
});

export const renameItem = UseCases.create({
  description: 'Rename an item',
  http: {
    route: { method: 'PUT', path: '/items/:id' },
    access: 'public',
    exec: (http, { id, name, withheld = false }: { id: string; name: string; withheld?: boolean }) =>
      http.call({ params: { id }, body: { name }, headers: withholding(withheld) }),
  },
});

export const deleteItem = UseCases.create({
  description: 'Delete an item',
  http: {
    route: { method: 'DELETE', path: '/items/:id' },
    access: 'public',
    exec: (http, { id, withheld = false }: { id: string; withheld?: boolean }) => http.call({ params: { id }, headers: withholding(withheld) }),
  },
});

export const writeJournal = UseCases.create({
  description: 'Write in the journal',
  http: {
    route: { method: 'POST', path: '/journal' },
    access: 'public',
    exec: (http, { entry, withheld = false }: { entry: string; withheld?: boolean }) => http.call({ body: { entry }, headers: withholding(withheld) }),
  },
});

export const announce = UseCases.create({
  description: 'Announce an item',
  http: {
    route: { method: 'POST', path: '/announcements' },
    access: 'public',
    exec: (http, { id, withheld = false }: { id: string; withheld?: boolean }) => http.call({ body: { id }, headers: withholding(withheld) }),
  },
});

export const askForQuote = UseCases.create({
  description: 'Ask for a quote',
  http: {
    route: { method: 'POST', path: '/quotes' },
    access: 'public',
    exec: (http, { item, withheld = false }: { item: string; withheld?: boolean }) => http.call({ body: { item }, headers: withholding(withheld) }),
  },
});

/** Read by the probes of the Givens: what the service holds, without changing it. */
export const lookUpItem = UseCases.create({
  description: 'Look up an item',
  http: {
    route: { method: 'GET', path: '/items/:id' },
    access: 'public',
    exec: (http, { id }: { id: string }) => http.call({ params: { id } }),
  },
});

export const reserveItem = UseCases.create({
  description: 'Reserve an item',
  http: {
    route: { method: 'POST', path: '/reservations' },
    access: 'public',
    exec: (http, { item, withheld = false }: { item: string; withheld?: boolean }) => http.call({ body: { item }, headers: withholding(withheld) }),
  },
});

export const fileDocument = UseCases.create({
  description: 'File a document',
  http: {
    route: { method: 'POST', path: '/documents' },
    access: 'public',
    exec: (http, { id, name, withheld = false }: { id: string; name: string; withheld?: boolean }) => http.call({ body: { id, name }, headers: withholding(withheld) }),
  },
});

export const retitleDocument = UseCases.create({
  description: 'Retitle a document',
  http: {
    route: { method: 'PUT', path: '/documents/:id' },
    access: 'public',
    exec: (http, { id, name, withheld = false }: { id: string; name: string; withheld?: boolean }) =>
      http.call({ params: { id }, body: { name }, headers: withholding(withheld) }),
  },
});

export const discardDocument = UseCases.create({
  description: 'Discard a document',
  http: {
    route: { method: 'DELETE', path: '/documents/:id' },
    access: 'public',
    exec: (http, { id, withheld = false }: { id: string; withheld?: boolean }) => http.call({ params: { id }, headers: withholding(withheld) }),
  },
});

export const writeNote = UseCases.create({
  description: 'Write a note',
  http: {
    route: { method: 'POST', path: '/notes' },
    access: 'public',
    exec: (http, { entry, withheld = false }: { entry: string; withheld?: boolean }) => http.call({ body: { entry }, headers: withholding(withheld) }),
  },
});

/** Read by the probes of the Givens on documents: what the service holds, without changing it. */
export const lookUpDocument = UseCases.create({
  description: 'Look up a document',
  http: {
    route: { method: 'GET', path: '/documents/:id' },
    access: 'public',
    exec: (http, { id }: { id: string }) => http.call({ params: { id } }),
  },
});

export const raiseAlert = UseCases.create({
  description: 'Raise an alert',
  http: {
    route: { method: 'POST', path: '/alerts' },
    access: 'public',
    exec: (http, { id, withheld = false, late = false }: { id: string; withheld?: boolean; late?: boolean }) =>
      http.call({ body: { id }, headers: { ...withholding(withheld), ...lateness(late) } }),
  },
});

export const ping = UseCases.create({
  description: 'Ping the live channel',
  http: {
    route: { method: 'POST', path: '/pings' },
    access: 'public',
    exec: (http, { id, withheld = false, late = false }: { id: string; withheld?: boolean; late?: boolean }) =>
      http.call({ body: { id }, headers: { ...withholding(withheld), ...lateness(late) } }),
  },
});

export const greet = UseCases.create({
  description: 'Greet someone by mail',
  http: {
    route: { method: 'POST', path: '/greetings' },
    access: 'public',
    exec: (http, { to, name, withheld = false, late = false }: { to: string; name: string; withheld?: boolean; late?: boolean }) =>
      http.call({ body: { to, name }, headers: { ...withholding(withheld), ...lateness(late) } }),
  },
});
