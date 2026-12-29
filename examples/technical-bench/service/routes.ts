import type { IncomingHttpHeaders } from 'node:http';

import type { Reading } from './reading-publisher.ts';
import { answerConditionsApp } from './conditions-app.ts';
import { answerDialogsApp } from './dialogs-app.ts';
import { answerFormsApp } from './forms-app.ts';
import { answerFrameApp } from './frame-app.ts';
import { answerOrderListApp } from './order-list-app.ts';
import { answerKeptApp } from './kept-app.ts';
import { answerLateApp } from './late-app.ts';
import { answerPhotosApp } from './photos-app.ts';
import { answerBoardApp } from './board-app.ts';
import { answerPriceApp } from './price-app.ts';
import { answerPostcodeApp } from './postcode-app.ts';
import { answerArchiveApp } from './archive-app.ts';
import { answerReloadApp } from './reload-app.ts';
import { answerSessionApp } from './session-app.ts';
import { answerScopesApp } from './scopes-app.ts';
import { answerCaptureApp } from './capture-app.ts';

export type BenchRequest = {
  readonly method: string;
  readonly url: URL;
  readonly headers: IncomingHttpHeaders;
  readonly body: Buffer<ArrayBuffer>;
};

export type BenchResponse = {
  readonly status: number;
  readonly headers?: Readonly<Record<string, string | readonly string[]>>;
  readonly body?: string | Uint8Array;
};

export const API_KEY_PARAMETER = 'api_key';

export const ORDERS_CSV = 'sku,quantity\nKB-01,2\n';

// The binary comment line a PDF writer puts second, so that tools read the file as bytes.
export const INVOICE_PDF = Uint8Array.from([
  ...new TextEncoder().encode('%PDF-1.4\n'),
  0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,
  ...new TextEncoder().encode('%%EOF\n'),
]);

export type BenchContext = {
  readonly apiKey: string;
  readonly publishReading: (reading: Reading) => Promise<void>;
  readonly pushAlert: (alert: { text: string }) => void;
  readonly cutLiveChannel: () => void;
  readonly refuseNextLiveConnection: () => void;
  /** Where the service asks each external API for its token: two addresses, which a test may point at one mock server. */
  readonly partners: { readonly catalog: string; readonly payments: string; readonly carrier: string };
};

export async function answer(request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  const route = `${request.method} ${request.url.pathname}`;
  if (route === 'GET /health') return { status: 200 };
  const sessionApp = answerSessionApp(request);
  if (sessionApp !== undefined) return sessionApp;
  const archiveApp = answerArchiveApp(request);
  if (archiveApp !== undefined) return archiveApp;
  const reloadApp = answerReloadApp(request);
  if (reloadApp !== undefined) return reloadApp;
  const keptApp = answerKeptApp(request);
  if (keptApp !== undefined) return keptApp;
  const lateApp = answerLateApp(request);
  if (lateApp !== undefined) return lateApp;
  const priceApp = answerPriceApp(request);
  if (priceApp !== undefined) return priceApp;
  const postcodeApp = answerPostcodeApp(request);
  if (postcodeApp !== undefined) return postcodeApp;
  const photosApp = answerPhotosApp(request);
  if (photosApp !== undefined) return photosApp;
  const conditionsApp = answerConditionsApp(request);
  if (conditionsApp !== undefined) return conditionsApp;
  const dialogsApp = answerDialogsApp(request);
  if (dialogsApp !== undefined) return dialogsApp;
  const frameApp = answerFrameApp(request);
  if (frameApp !== undefined) return frameApp;
  const scopesApp = answerScopesApp(request);
  if (scopesApp !== undefined) return scopesApp;
  const captureApp = answerCaptureApp(request);
  if (captureApp !== undefined) return captureApp;
  const boardApp = answerBoardApp(request);
  if (boardApp !== undefined) return boardApp;
  const formsApp = answerFormsApp(request);
  if (formsApp !== undefined) return formsApp;
  const orderListApp = answerOrderListApp(request);
  if (orderListApp !== undefined) return orderListApp;
  // Reserved in the suite but left unguarded here on purpose: a caller presenting nothing gets through.
  if (route === 'GET /opening-hours') return json(200, { opens: '09:00', closes: '18:00' });
  if (request.url.searchParams.get(API_KEY_PARAMETER) !== context.apiKey) return json(401, { error: 'unknown API key' });
  switch (route) {
    case 'GET /echo':
      return json(200, echoOf(request));
    case 'GET /preferences':
      return {
        status: 200,
        headers: { 'set-cookie': ['session=bench-session; Path=/; HttpOnly', 'theme=dark; Path=/'] },
      };
    case 'GET /exports/latest.csv':
      return { status: 302, headers: { location: '/exports/orders.csv' } };
    case 'GET /exports/orders.csv':
      return { status: 200, headers: { 'content-type': 'text/csv; charset=utf-8' }, body: ORDERS_CSV };
    case 'GET /exports/invoice.pdf':
      return { status: 200, headers: { 'content-type': 'application/pdf' }, body: INVOICE_PDF };
    case 'POST /imports':
      return json(200, { contentType: request.headers['content-type'], text: request.body.toString('utf8') });
    case 'POST /uploads':
      return json(200, await uploadOf(request));
    case 'POST /readings':
      await context.publishReading(JSON.parse(request.body.toString('utf8')) as Reading);
      return { status: 202 };
    case 'POST /alerts':
      context.pushAlert(JSON.parse(request.body.toString('utf8')) as { text: string });
      return { status: 202 };
    case 'POST /live/cut':
      context.cutLiveChannel();
      return { status: 202 };
    case 'POST /live/refuse-next':
      context.refuseNextLiveConnection();
      return { status: 202 };
    case 'POST /tokens':
      return json(200, { catalog: await tokenFrom(context.partners.catalog), payments: await tokenFrom(context.partners.payments) });
    case 'POST /tokens/catalog/renewed':
      return json(200, await renewedToken(context.partners.catalog));
    case 'POST /tokens/all':
      return json(200, {
        catalog: await tokenFrom(context.partners.catalog),
        payments: await tokenFrom(context.partners.payments),
        carrier: await tokenFrom(context.partners.carrier),
      });
    case 'POST /notices':
      await fetch(`${context.partners.catalog}/notices`, { method: 'POST', body: request.body, headers: { 'content-type': 'application/json' } });
      return { status: 202 };
    case 'POST /notices/replaced':
      return replaceNotice(context, JSON.parse(request.body.toString('utf8')) as { text: string; previous?: string });
    case 'POST /tokens/carrier':
      return json(200, { carrier: await tokenFrom(context.partners.carrier) });
    case 'POST /tokens/carrier/if-any':
      return json(200, { carrier: await tokenIfAnyFrom(context.partners.carrier) });
    default:
      return json(404, { error: `no route ${route}` });
  }
}

async function tokenFrom(partner: string): Promise<string> {
  const response = await fetch(`${partner}/oauth/token`, { method: 'POST' });
  return ((await response.json()) as { access_token: string }).access_token;
}

async function renewedToken(partner: string): Promise<{ before: string; after: string }> {
  const before = await tokenFrom(partner);
  await fetch(`${partner}/oauth/revoke`, { method: 'POST' });
  return { before, after: await tokenFrom(partner) };
}

async function tokenIfAnyFrom(partner: string): Promise<string | null> {
  const response = await fetch(`${partner}/oauth/token`, { method: 'POST' });
  return response.ok ? ((await response.json()) as { access_token: string }).access_token : null;
}

function echoOf(request: BenchRequest): { query: Record<string, string>; headers: IncomingHttpHeaders } {
  return { query: Object.fromEntries(request.url.searchParams), headers: request.headers };
}

async function uploadOf(request: BenchRequest): Promise<{ fields: Record<string, string>; files: UploadedFile[] }> {
  const form = await new Response(request.body, { headers: { 'content-type': request.headers['content-type'] ?? '' } }).formData();
  const fields: Record<string, string> = {};
  const files: UploadedFile[] = [];
  for (const [field, value] of form) {
    if (typeof value === 'string') fields[field] = value;
    else files.push({ field, name: value.name, type: value.type, text: await value.text() });
  }
  return { fields, files };
}

type UploadedFile = { field: string; name: string; type: string; text: string };

function json(status: number, body: unknown): BenchResponse {
  return { status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}

async function replaceNotice(context: BenchContext, { text, previous }: { text: string; previous?: string }): Promise<BenchResponse> {
  if (previous !== undefined) await fetch(`${context.partners.catalog}/notices/${encodeURIComponent(previous)}`, { method: 'DELETE' });
  await fetch(`${context.partners.catalog}/notices`, { method: 'POST', body: JSON.stringify({ text }), headers: { 'content-type': 'application/json' } });
  return { status: 202 };
}
