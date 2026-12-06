import { isSensitiveName, REDACTED, withoutSecrets } from '../core/sensitive-values';

export type RequestHeaders = Readonly<Record<string, string>>;

// A failed assertion writes the observed calls with JSON.stringify, and its message reaches the report.
export function requestHeaders(raw: Readonly<Record<string, string>> | undefined): RequestHeaders {
  const headers = Object.fromEntries(Object.entries(raw ?? {}).map(([name, value]) => [name.toLowerCase(), value]));
  return Object.defineProperty(headers, 'toJSON', {
    enumerable: false,
    value: () => Object.fromEntries(Object.entries(headers).map(([name, value]) => [name, isSensitiveName(name) ? REDACTED : withoutSecrets(value)])),
  });
}
