export type HttpCodeMeaning = 'success' | 'redirect' | 'clientError' | 'serverError';

const MEANING_BY_FAMILY: Readonly<Record<string, HttpCodeMeaning>> = { '2': 'success', '3': 'redirect', '4': 'clientError', '5': 'serverError' };

export function httpCodeMeaning(code: string | number): HttpCodeMeaning | undefined {
  const written = String(code);
  return /^\d{3}$/.test(written) ? MEANING_BY_FAMILY[written[0]!] : undefined;
}
