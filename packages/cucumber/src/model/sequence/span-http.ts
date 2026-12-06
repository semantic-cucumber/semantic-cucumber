import type { SequenceStep } from './diagram';

/** The path (and query) of an absolute URL; the input itself when it is not one. */
export function pathOfUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname + (parsed.search || '');
  } catch {
    return url;
  }
}

export function hostOfUrl(url: string | undefined): string | undefined {
  try {
    return new URL(url ?? '').host;
  } catch {
    return undefined;
  }
}

function attribute(step: SequenceStep, key: string): string | undefined {
  const value = step.attributes[key];
  return value === undefined || value === '' ? undefined : String(value);
}

/** Upper-cased; the span name stands in when OTel left no method attribute. */
export function httpMethodOf(step: SequenceStep): string {
  return String(attribute(step, 'http.request.method') ?? (step.name || '')).toUpperCase();
}

/** The concrete path called, read from the span or, failing that, from its target URL. */
export function httpPathOf(step: SequenceStep): string {
  return attribute(step, 'url.path') ?? pathOfUrl(step.target ?? '');
}

/** The measured path only: some joins must not guess it from the target URL. */
export function measuredHttpPathOf(step: SequenceStep): string | undefined {
  return attribute(step, 'url.path');
}

/** Legacy semantic-convention keys included: the SUT's HTTP server instrumentation may predate them. */
export function inboundMethodOf(step: SequenceStep): string {
  return String(
    attribute(step, 'http.request.method') ?? attribute(step, 'http.method') ?? (step.name || ''),
  ).toUpperCase();
}

export function inboundPathOf(step: SequenceStep): string {
  return attribute(step, 'url.path') ?? attribute(step, 'http.target') ?? pathOfUrl(step.target ?? '');
}
