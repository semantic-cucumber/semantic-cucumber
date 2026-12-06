import type { ServedFileFacts } from '@semantic-cucumber/system';


/** A request a scenario's mock recorded on a route: what was sent and what the mock answered. */
export interface CallSample {
  /** The scenario that made it, by its title. */
  readonly scenario: string;
  readonly url: string;
  readonly body?: string;
  readonly status?: number;
  readonly response?: string;
  readonly responseFile?: ServedFileFacts;
}

/** The requests shown per route: enough to read the payloads, not every call of a long suite. */
export const SAMPLES_PER_ROUTE = 5;

export function joinedSamples(left: readonly CallSample[] | undefined, right: readonly CallSample[] | undefined): { samples?: readonly CallSample[] } {
  const samples = [...(left ?? []), ...(right ?? [])].slice(0, SAMPLES_PER_ROUTE);
  return samples.length === 0 ? {} : { samples };
}

/**
 * The address the application called. Under a mount point, `url` is the route the operations match, the prefix taken
 * off but a browser's origin kept: an address no one called, never shown.
 */
export function calledUrlOf(recorded: Readonly<Record<string, unknown>>): unknown {
  return typeof recorded['calledUrl'] === 'string' ? recorded['calledUrl'] : recorded['url'];
}

/** A recorded call as it is shown whole, its `url` the address the application called. */
export function asCalled(raw: string): string {
  const recorded = parsedRecord(raw);
  if (recorded === undefined || typeof recorded['calledUrl'] !== 'string') return raw;
  const { calledUrl, ...rest } = recorded;
  return JSON.stringify({ ...rest, url: calledUrl });
}

/** A recorded request, as the run keeps it (`{ url, method, bodyText, responseStatus, responseBodyText }`); none if unreadable. */
export function callSampleOf(raw: string, scenarioKey: string): CallSample | undefined {
  const recorded = parsedRecord(raw);
  if (recorded === undefined || typeof recorded['url'] !== 'string') return undefined;
  const body = bodyTextOf(recorded, 'body');
  const response = bodyTextOf(recorded, 'responseBody');
  const responseFile = recordedFile(recorded);
  return {
    scenario: scenarioTitleOf(scenarioKey),
    url: calledUrlOf(recorded) as string,
    ...(body === undefined ? {} : { body }),
    ...withNumericStatus(recordedStatus(recorded)),
    ...(response === undefined ? {} : { response }),
    ...(responseFile === undefined ? {} : { responseFile }),
  };
}

function bodyTextOf(recorded: Readonly<Record<string, unknown>>, field: 'body' | 'responseBody'): string | undefined {
  const text = recordedText(recorded, field);
  return typeof text === 'string' && text !== '' ? text : undefined;
}

/** The run names a scenario `feature:line|title`. */
function scenarioTitleOf(key: string): string {
  const bar = key.indexOf('|');
  return bar < 0 ? key : key.slice(bar + 1);
}

function parsedRecord(raw: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** The code a mock answered a recorded call with; nothing for a call no mock answered. */
export function recordedStatus(recorded: Readonly<Record<string, unknown>>): number | string | undefined {
  const status = recorded['responseStatus'];
  return typeof status === 'number' || typeof status === 'string' ? status : undefined;
}

function withNumericStatus(status: number | string | undefined): { readonly status?: number } {
  return typeof status === 'number' ? { status } : {};
}

/** The text a recorded call sent or got back, as it went: `body` arrives decoded, its text beside it. */
export function recordedText(recorded: Readonly<Record<string, unknown>>, field: 'body' | 'responseBody'): unknown {
  return recorded[`${field}Text`] ?? recorded[field];
}

/** The file a mock answered a recorded call with; none for a body, or for a file the run kept only in part. */
export function recordedFile(recorded: Readonly<Record<string, unknown>>): ServedFileFacts | undefined {
  const file = recorded['responseFile'];
  if (typeof file !== 'object' || file === null) return undefined;
  const { name, contentType, size } = file as Record<string, unknown>;
  return typeof name === 'string' && typeof contentType === 'string' && typeof size === 'number' ? { name, contentType, size } : undefined;
}
