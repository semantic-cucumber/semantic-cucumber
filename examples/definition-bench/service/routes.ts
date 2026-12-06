import type { Alerts } from './alerts.ts';
import type { Announcements } from './announcements.ts';
import type { DocumentsStore } from './documents-store.ts';
import type { ItemsStore } from './items-store.ts';
import type { Live } from './live.ts';
import { PAGES } from './pages.ts';

export type BenchRequest = {
  readonly method: string;
  readonly url: URL;
  /** Asked by the scenario that checks the effect did not happen: the service answers, and does nothing. */
  readonly withheld: boolean;
  /** Asked by the scenario whose effect comes after the answer: the service answers at once, and produces it later. */
  readonly late: boolean;
  readonly body: Record<string, unknown>;
};

export type BenchResponse = { readonly status: number; readonly body?: unknown; readonly html?: string };

export type BenchContext = {
  readonly items: ItemsStore;
  readonly documents: DocumentsStore;
  readonly announcements: Announcements;
  readonly alerts: Alerts;
  readonly live: Live;
  readonly pricingUrl: string;
};

const WITHHELD: BenchResponse = { status: 503, body: { error: 'withheld' } };
const LATE_EFFECT_MS = 300;
const WELCOME_MS = 400;
const ITEM_PATH = /^\/items\/([^/]+)$/;
const DOCUMENT_PATH = /^\/documents\/([^/]+)$/;
const SHELF_PATH = /^\/shelf\/([^/]+)$/;

export async function answer(request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  const route = `${request.method} ${request.url.pathname}`;
  if (route === 'GET /health') return { status: 200 };
  const page = request.method === 'GET' ? PAGES[request.url.pathname] : undefined;
  if (page !== undefined) return { status: 200, html: page };
  if (route === 'GET /front/welcome') return new Promise((resolve) => setTimeout(() => resolve({ status: 200, body: { text: 'Welcome to the shelf' } }), WELCOME_MS));
  if (request.withheld) return WITHHELD;
  if (request.late) {
    setTimeout(() => void answer({ ...request, late: false }, context), LATE_EFFECT_MS);
    return { status: 202 };
  }
  if (route === 'POST /items') return createItem(request, context);
  if (route === 'POST /journal') return writeJournal(request, context);
  if (route === 'POST /announcements') return announce(request, context);
  if (route === 'POST /quotes') return requestQuote(request, context);
  if (route === 'POST /reservations') return reserveItem(request, context);
  if (route === 'POST /alerts') return raiseAlert(request, context);
  if (route === 'POST /pings') return ping(request, context);
  if (route === 'POST /greetings') return greet(request, context);
  if (route === 'POST /documents') return createDocument(request, context);
  if (route === 'POST /notes') return writeNote(request, context);
  const document = DOCUMENT_PATH.exec(request.url.pathname);
  if (document !== null) return documentAnswer(document[1]!, request, context);
  const shelved = SHELF_PATH.exec(request.url.pathname);
  if (shelved !== null && request.method === 'PUT') return shelveItem(shelved[1]!, request, context);
  const item = ITEM_PATH.exec(request.url.pathname);
  if (item !== null && request.method === 'GET') return lookUpItem(item[1]!, context);
  if (item !== null && request.method === 'PUT') return renameItem(item[1]!, request, context);
  if (item !== null && request.method === 'DELETE') return deleteItem(item[1]!, context);
  return { status: 404, body: { error: `no route ${route}` } };
}

async function createItem(request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  const item = { id: String(request.body['id']), name: String(request.body['name']) };
  await context.items.insert(item);
  return { status: 201, body: item };
}

/** An item put on the shelf, its id in the path and its name in the body: a route no use case of the test project declares yet. */
async function shelveItem(id: string, request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  const item = { id, name: String(request.body['name']) };
  await context.items.insert(item);
  return { status: 201, body: item };
}

async function raiseAlert(request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  await context.alerts.publish({ id: String(request.body['id']) });
  return { status: 202 };
}

function ping(request: BenchRequest, context: BenchContext): BenchResponse {
  context.live.broadcast({ type: 'ping', id: String(request.body['id']) });
  return { status: 202 };
}

/** A mail sent through the mail provider the mock server stands for: one route, the kind of mail in the body. */
async function greet(request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  const mail = { recipient: String(request.body['to']), kind: 'greeting', fields: { name: String(request.body['name']) } };
  await fetch(`${context.pricingUrl}/mailer/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(mail) });
  return { status: 202 };
}

async function createDocument(request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  const document = { id: String(request.body['id']), name: String(request.body['name']) };
  await context.documents.insert(document);
  return { status: 201, body: document };
}

async function writeNote(request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  await context.documents.note(String(request.body['entry']));
  return { status: 201 };
}

async function documentAnswer(id: string, request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  if (request.method === 'GET') {
    const found = await context.documents.find(id);
    return found === undefined ? { status: 404, body: { error: `no document ${id}` } } : { status: 200, body: found };
  }
  if (request.method === 'PUT') {
    const document = { id, name: String(request.body['name']) };
    await context.documents.rename(document);
    return { status: 200, body: document };
  }
  if (request.method === 'DELETE') {
    await context.documents.delete(id);
    return { status: 204 };
  }
  return { status: 405, body: { error: `no ${request.method} on a document` } };
}

async function renameItem(id: string, request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  const item = { id, name: String(request.body['name']) };
  await context.items.rename(item);
  return { status: 200, body: item };
}

async function deleteItem(id: string, context: BenchContext): Promise<BenchResponse> {
  await context.items.delete(id);
  return { status: 204 };
}

async function writeJournal(request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  await context.items.journal(String(request.body['entry']));
  return { status: 201 };
}

async function announce(request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  await context.announcements.publish({ id: String(request.body['id']) });
  return { status: 202 };
}

async function lookUpItem(id: string, context: BenchContext): Promise<BenchResponse> {
  const item = await context.items.find(id);
  return item === undefined ? { status: 404, body: { error: `no item ${id}` } } : { status: 200, body: item };
}

/**
 * The warehouse's answer, passed on as pricing's is: a call no system of the test project declares yet, for the cases
 * where the assistant declares it on the way.
 */
async function reserveItem(request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  return passedOn(`${context.pricingUrl}/warehouse/reservations`, { item: String(request.body['item']) });
}

/**
 * Pricing's answer, passed on: a price when it gives one, none when nothing answers the call (the mock's 404), and a
 * 502 when it is down, so that each of the Givens that pose pricing changes what the operator gets.
 */
async function requestQuote(request: BenchRequest, context: BenchContext): Promise<BenchResponse> {
  return passedOn(`${context.pricingUrl}/pricing/quotes`, { item: String(request.body['item']) });
}

async function passedOn(url: string, sent: Record<string, string>): Promise<BenchResponse> {
  const answered = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sent) }).catch(() => undefined);
  if (answered === undefined || answered.status >= 500) return { status: 502, body: { error: `${url} is down` } };
  if (!answered.ok) return { status: 200, body: sent };
  return { status: 200, body: { ...sent, ...((await answered.json().catch(() => ({}))) as Record<string, unknown>) } };
}
