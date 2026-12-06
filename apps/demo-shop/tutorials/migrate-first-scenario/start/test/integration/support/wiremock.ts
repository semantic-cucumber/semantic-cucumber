import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { environment } from './environment';

const MAPPINGS_FOLDER = join(import.meta.dirname, '../wiremock/mappings');

export interface RecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}

interface JournalEntry {
  readonly request: { readonly method: string; readonly url: string; readonly body?: string };
}

export async function resetWireMock(): Promise<void> {
  await callAdmin('POST', '/__admin/reset');
}

export async function loadMappingFiles(): Promise<void> {
  const mappings = readdirSync(MAPPINGS_FOLDER)
    .filter((file) => file.endsWith('.json'))
    .map((file) => JSON.parse(readFileSync(join(MAPPINGS_FOLDER, file), 'utf8')));
  await callAdmin('POST', '/__admin/mappings/import', { mappings });
}

export async function stubFailure(method: string, urlPath: string, status: number): Promise<void> {
  await callAdmin('POST', '/__admin/mappings', { priority: 1, request: { method, urlPath }, response: { status } });
}

export async function recordedRequests(method: string, path: string): Promise<RecordedRequest[]> {
  const journal = (await callAdmin('GET', '/__admin/requests')) as { requests: JournalEntry[] };
  return journal.requests
    .map(({ request }) => ({
      method: request.method,
      path: new URL(request.url, environment.wiremockUrl).pathname,
      body: request.body ? JSON.parse(request.body) : undefined,
    }))
    .filter((request) => request.method === method && request.path === path);
}

async function callAdmin(method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`${environment.wiremockUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`WireMock ${method} ${path} answered ${response.status}: ${await response.text()}`);
  const text = await response.text();
  return text === '' ? undefined : JSON.parse(text);
}
