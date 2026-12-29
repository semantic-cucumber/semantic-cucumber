import { UseCases } from '@semantic-cucumber/cucumber';

export type Echo = { query: Record<string, string>; headers: Record<string, string> };

export type Upload = {
  fields: Record<string, string>;
  files: { field: string; name: string; type: string; text: string }[];
};

export type Import = { contentType: string; text: string };

export const readEchoWithQuery = UseCases.create({
  description: 'Read what the service received, with a query of the call',
  http: {
    route: { method: 'GET', path: '/echo' },
    access: 'authenticated',
    exec: (http, { query }: { query: string }) => http.call<Echo>({ query }),
  },
});

export const readEchoWithHeader = UseCases.create({
  description: 'Read what the service received, with a header of the call',
  http: {
    route: { method: 'GET', path: '/echo' },
    access: 'authenticated',
    exec: (http, { name, value }: { name: string; value: string }) => http.call<Echo>({ headers: { [name]: value } }),
  },
});

export const readPreferences = UseCases.create({
  description: 'Read the preferences, set as cookies',
  http: {
    route: { method: 'GET', path: '/preferences' },
    access: 'authenticated',
    exec: (http) => http.call(),
  },
});

export const exportOrders = UseCases.create({
  description: 'Export the orders as CSV',
  http: {
    route: { method: 'GET', path: '/exports/orders.csv' },
    access: 'authenticated',
    exec: (http) => http.call<string>(),
  },
});

export const readLatestExport = UseCases.create({
  description: 'Ask for the latest export, answered by a redirect',
  http: {
    route: { method: 'GET', path: '/exports/latest.csv' },
    access: 'authenticated',
    exec: (http) => http.call(),
  },
});

export const downloadInvoice = UseCases.create({
  description: 'Download an invoice as PDF',
  http: {
    route: { method: 'GET', path: '/exports/invoice.pdf' },
    access: 'authenticated',
    exec: (http) => http.call<Uint8Array>(),
  },
});

export const importCsv = UseCases.create({
  description: 'Import a CSV sent as text',
  http: {
    route: { method: 'POST', path: '/imports' },
    access: 'authenticated',
    exec: (http, { csv }: { csv: string }) => http.call<Import>({ body: csv, headers: { 'Content-Type': 'text/csv' } }),
  },
});

export const uploadFile = UseCases.create({
  description: 'Upload a file as multipart',
  http: {
    route: { method: 'POST', path: '/uploads' },
    access: 'authenticated',
    exec: (http, { name, content }: { name: string; content: string }) => {
      const form = new FormData();
      form.append('label', 'bench');
      form.append('file', new Blob([content], { type: 'text/plain' }), name);
      return http.call<Upload>({ body: form });
    },
  },
});

export type Tokens = { catalog: string; payments: string };
export type AllTokens = Tokens & { carrier: string };

export const askForAllTokens = UseCases.create({
  description: 'Ask the three external APIs for their tokens',
  http: {
    route: { method: 'POST', path: '/tokens/all' },
    access: 'authenticated',
    exec: (http) => http.call<AllTokens>(),
  },
});

export const renewCatalogToken = UseCases.create({
  description: 'Renew the token of the catalog',
  http: {
    route: { method: 'POST', path: '/tokens/catalog/renewed' },
    access: 'authenticated',
    exec: (http) => http.call<{ before: string; after: string }>(),
  },
});

export const askForCarrierToken = UseCases.create({
  description: 'Ask the carrier for its token',
  http: {
    route: { method: 'POST', path: '/tokens/carrier' },
    access: 'authenticated',
    exec: (http) => http.call<{ carrier: string }>(),
  },
});

export const askForCarrierTokenIfAny = UseCases.create({
  description: 'Ask the carrier for its token, if it hands any',
  http: {
    route: { method: 'POST', path: '/tokens/carrier/if-any' },
    access: 'authenticated',
    exec: (http) => http.call<{ carrier: string | null }>(),
  },
});

export const askForTokens = UseCases.create({
  description: 'Ask each external API for its token',
  http: {
    route: { method: 'POST', path: '/tokens' },
    access: 'authenticated',
    exec: (http) => http.call<Tokens>(),
  },
});

export const postNotice = UseCases.create({
  description: 'Post a notice to the catalog',
  http: {
    route: { method: 'POST', path: '/notices' },
    access: 'authenticated',
    exec: (http, { text }: { text: string }) => http.call({ body: { text } }),
  },
});

export const replaceNotice = UseCases.create({
  description: 'Replace a notice of the catalog',
  http: {
    route: { method: 'POST', path: '/notices/replaced' },
    access: 'authenticated',
    exec: (http, { text, previous }: { text: string; previous?: string }) => http.call({ body: { text, previous } }),
  },
});

export const readOpeningHours = UseCases.create({
  description: 'Read the opening hours',
  http: {
    route: { method: 'GET', path: '/opening-hours' },
    access: 'authenticated',
    exec: (http) => http.call(),
  },
});
