import { EXPECTED_RULE, isExpectedRule } from './expected-rule';

export const REDACTED = '<redacted>';

// A name that holds one of these words carries a secret, whatever surrounds the word.
const SECRET_WORDS = ['password', 'passwd', 'passphrase', 'motdepasse', 'secret', 'apikey', 'accesskey', 'subscriptionkey', 'privatekey'];
// The last word of a header, of a column or of a dotted attribute: `set-cookie`, `http.request.header.authorization`.
const SECRET_ENDINGS = ['token', 'cookie', 'authorization'];
const SECRET_NAMES = new Set(['pwd', 'mdp', 'pin', 'otp', 'cvv', 'cvc', 'auth', 'credential', 'credentials', 'jsessionid', 'phpsessid', 'aspnetsessionid', 'laravelsession', 'connectsid', 'csrf', 'codeverifier']);
// A secret in an address or a form, a business word in a body: a promotion `code`, the `signature` of a contract.
const ADDRESS_SECRET_NAMES = new Set(['code', 'sig', 'signature', 'xamzsignature', 'xamzcredential', 'xgoogsignature', 'xgoogcredential']);
// A session is a secret where it is a cookie, and a business identifier in most bodies and tables.
const SESSION_COOKIES = new Set(['session', 'sessionid', 'sid']);
const COOKIE_NAME_PREFIXES = /^__(?:host|secure)-/i;
const JSON_WEB_TOKENS = /eyJ[\w-]{1,4096}\.eyJ[\w-]{1,8192}\.[\w-]{0,1024}/g;
// The name of a scheme is written in any case: `bearer`, as HTTP/2 clients send it, is `Bearer`.
const BEARER_CREDENTIALS = /\b(Bearer)\s+(?!<redacted>)[\w.~+/=-]{20,}/gi;
// In a form body or the query of an address only: a statement (`SET password_hash=?`) is no value to mask.
// The comma before a space separates two images of a list.
const NAMED_VALUES = /(^|[?&])([\w.%[\]-]+)=(?!<redacted>)([^&\s#]+?)(?=,?(?:[&\s#]|$))/g;
// An address a text quotes or holds in `url(…)` ends where it was opened, never before: a secret may hold a quote or a
// bracket, which no encoding of an address escapes. Bounded, for a page of millions of characters without a space.
const QUOTED_ADDRESSES = /(["'`])([^"'`\s?]{0,4096}\?)((?:(?!\\?\1(?![\p{L}\p{N}]))\S){0,8192})/gu;
const ADDRESSES_IN_BRACKETS = /(\()([^"'`\s?()]{0,4096}\?)((?:(?!\)(?![\p{L}\p{N}]))\S){0,8192})/gu;
// A quoted value after a name, as a diff, a body cut short or a statement writes it. An empty one tells a value was erased.
const QUOTED_VALUES = /(?<![\w.-])(?<nameQuote>["'`]?)(?<name>[\w.-]{1,64})\k<nameQuote>(?<separator>\s*[:=]\s*)(?<quote>["'])(?:\\.|(?!\k<quote>)[^\\\n]){1,4096}\k<quote>/g;
// A cache is often given a password and no user; a password may hold an `@`. A port that ends an address, or is
// followed by more text, is none: `https://shop.example:8443,alice@shop.example` lists an address and a mail. What
// comes before a host, told by its port or its path, is one all the same: `postgres://shop:2024,Prod@db/orders`.
const PORT = '\\d{1,5}(?:[,;?#)"\'`<}\\\\]|$)(?![^\\s/@]*@[^\\s/@:,;]+(?::\\d|\\/))';
const ADDRESS_PASSWORDS = new RegExp(`\\b([a-z][\\w+.-]{0,30}:\\/\\/)[^\\s/@:?#]{0,256}:(?!${PORT})[^\\s/@]{1,256}(?:@[^\\s/@:,;]{1,256})*@`, 'gi');
// On the web all that stands before the host is a credential, a token alone included. A host already read is not one:
// what follows it, a comma, a tag or a bracket, starts another text.
const HOST_THEN_ANOTHER_TEXT = '(?:[\\w-]+(?:\\.[\\w-]+)+(?::\\d{1,5})?|[\\w-]+:\\d{1,5}|localhost)[,;)(\'}]';
const WEB_CREDENTIALS = new RegExp(`\\b((?:https?|wss?):\\/\\/)(?!${HOST_THEN_ANOTHER_TEXT})[^\\s/?#"\`<>{}\\\\]{1,512}@`, 'gi');
// The content of an XML element that holds text alone, a CDATA section included.
const XML_ELEMENTS = /<((?:[\w.-]{1,64}:)?([\w.-]{1,64}))(\s[^<>]{0,1024})?>(\s{0,256}<!\[CDATA\[[\s\S]{0,8192}?\]\]>\s{0,256}|[^<]{1,8192})<\/\1>/g;
// The value of a multipart field runs to the next boundary, or to the end of a body cut short.
const MULTIPART_FIELDS = /(Content-Disposition:[^\r\n]{0,512}?;\s?name="([^"\r\n]{1,64})"[^\r\n]{0,512}(?:\r?\n[A-Za-z-]{1,64}:[^\r\n]{0,512}){0,8}\r?\n\r?\n)(?!\r?\n--)([\s\S]+?)(?=\r?\n--|$)/gi;
const BASIC_CREDENTIALS = /\b(Basic)\s+([A-Za-z0-9+/]{8,4096}={0,2})(?![\w+/=])/gi;

function normalized(name: string): string {
  return name.toLowerCase().replace(/[-_.\s]/g, '');
}

export interface SecretNames {
  /** Names the rule does not know, whose value the run masks too. */
  readonly mask?: readonly string[];
  /** Names the rule masks for the name alone, whose value the project wants shown. */
  readonly show?: readonly string[];
}

// One for the process, set once from the project's configuration: a sample, a failure message and the run itself are
// masked from places that share no argument.
let declared = { mask: new Set<string>(), show: new Set<string>() };

export type SecretNameProblem =
  | { readonly kind: 'notLists' }
  | { readonly kind: 'unreadKey'; readonly key: string }
  | { readonly kind: 'notNames'; readonly list: 'mask' | 'show' }
  | { readonly kind: 'inBothLists'; readonly name: string };

/**
 * What makes the names of a project unusable. A key the rule does not read is one of them: `masks` written for `mask`
 * would leave a secret shown without a word.
 */
export function secretNameProblems(names: unknown): SecretNameProblem[] {
  if (names === undefined) return [];
  if (!isRecord(names)) return [{ kind: 'notLists' }];
  const lists = names;
  const unread = Object.keys(lists).filter((key) => key !== 'mask' && key !== 'show').map((key): SecretNameProblem => ({ kind: 'unreadKey', key }));
  const namesOf = (list: 'mask' | 'show') => (lists[list] === undefined || isListOfNames(lists[list]) ? ((lists[list] ?? []) as readonly string[]) : undefined);
  const notNames = (['mask', 'show'] as const).filter((list) => namesOf(list) === undefined).map((list): SecretNameProblem => ({ kind: 'notNames', list }));
  const shown = new Set((namesOf('show') ?? []).map(normalized));
  const inBoth = (namesOf('mask') ?? []).filter((name) => shown.has(normalized(name))).map((name): SecretNameProblem => ({ kind: 'inBothLists', name }));
  return [...unread, ...notNames, ...inBoth];
}

function isListOfNames(list: unknown): list is readonly string[] {
  return Array.isArray(list) && list.every((name) => typeof name === 'string' && name.trim() !== '');
}

/** The names of the project replace those declared before; none declared, the rule alone decides. */
export function declareSecretNames(names: SecretNames): void {
  declared = { mask: new Set((names.mask ?? []).map(normalized)), show: new Set((names.show ?? []).map(normalized)) };
}

function isSecretInAddress(name: string): boolean {
  return isSensitiveName(name) || isAmongUnlessShown(ADDRESS_SECRET_NAMES, name);
}

function isSecretCookieName(name: string): boolean {
  if (declared.show.has(normalized(name))) return false;
  const unprefixed = name.replace(COOKIE_NAME_PREFIXES, '');
  return isSensitiveName(name) || isSensitiveName(unprefixed) || isAmongUnlessShown(SESSION_COOKIES, unprefixed);
}

function isAmongUnlessShown(names: ReadonlySet<string>, name: string): boolean {
  const plain = normalized(name);
  return names.has(plain) && !declared.show.has(plain);
}

/** A field, header, column, form key or query parameter whose value a run never publishes. */
export function isSensitiveName(name: string): boolean {
  const plain = normalized(name);
  if (declared.mask.has(plain)) return true;
  if (declared.show.has(plain)) return false;
  return SECRET_NAMES.has(plain) || SECRET_ENDINGS.some((ending) => plain.endsWith(ending)) || SECRET_WORDS.some((word) => plain.includes(word));
}

/**
 * Whether the field `key` of `holder` is published masked: under a sensitive name, or as the `value` of a pair named
 * after one, a `{ name, value }` cookie or header, a `{ key, value }` entry of the browser storage, its value a text. A value that is absent, empty or a flag tells
 * nothing of the secret, and stays, as does a rule a Then expects that carries no value the author wrote.
 */
export function isMaskedField(holder: unknown, key: string, value: unknown): boolean {
  if (!mayHoldSecret(value)) return false;
  if (isSensitiveName(key)) return true;
  if (key !== 'value' || !isRecord(holder)) return false;
  const pairName = isStorageEntry(holder, value) ? holder['key'] : holder['name'];
  return typeof pairName === 'string' && isSecretCookieName(pairName);
}

// The key of a message or of a cache entry is no name: only the pair the browser storage is read as, a text under a key.
function isStorageEntry(holder: Readonly<Record<string, unknown>>, value: unknown): boolean {
  return Object.keys(holder).length === 2 && 'key' in holder && (typeof value === 'string' || isExpectedRule(value));
}

function mayHoldSecret(value: unknown): boolean {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return false;
  return !isExpectedRule(value) || value[EXPECTED_RULE].carriesWrittenValues;
}

/**
 * The value as a run publishes it. The code under test and the steps keep reading the real values: only what is
 * written (a sample, a failure message, the run itself) goes through here. A text that is JSON is read as such, and
 * kept as written when it holds no secret; elsewhere a `name=value` is judged on its name, in a form body as in the
 * query of an address.
 */
export function withoutSecrets<Value>(value: Value): Value;
export function withoutSecrets(value: unknown): unknown {
  if (typeof value === 'string') return textWithoutSecrets(value);
  if (Array.isArray(value)) return value.map((element) => withoutSecrets(element));
  // A rule is masked whole, by the field that holds it, never within: it must stay one to be shown as written.
  if (value instanceof Date || value instanceof RegExp || isExpectedRule(value)) return value;
  if (hasOwnSerialization(value)) return withoutSecrets(value.toJSON());
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, isMaskedField(value, key, nested) ? REDACTED : publishedField(key, nested)]));
  }
  return value;
}

// What the cookies add to the rule comes after it, on what it left: a branch of their own once lost what it masked.
function publishedField(key: string, value: unknown): unknown {
  const published = withoutSecrets(value);
  return normalized(key) === 'cookies' && isRecord(published) && !isExpectedRule(published) ? withoutSecretCookies(published) : published;
}

function withoutSecretCookies(cookies: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cookies).map(([name, cookie]) => [name, isSecretCookieName(name) && mayHoldSecret(cookie) ? REDACTED : cookie]));
}

function textWithoutSecrets(text: string): string {
  const structured = jsonOf(text);
  if (structured !== undefined) {
    const written = JSON.stringify(structured);
    const published = JSON.stringify(withoutSecrets(structured));
    return published === written ? text : published;
  }
  // A long body in base64 holds `eyJ` by the thousand and no token: the search is only run where one may stand.
  const withoutTokens = text.includes('.eyJ') ? text.replace(JSON_WEB_TOKENS, REDACTED) : text;
  return withoutNamedValues(withoutMarkupValues(withoutCredentials(withoutTokens)));
}

function withoutCredentials(text: string): string {
  const withoutBearers = text.replace(BEARER_CREDENTIALS, (_written, scheme: string) => `${scheme} ${REDACTED}`);
  const withoutBasics = withoutBearers.replace(BASIC_CREDENTIALS, (written, scheme: string, encoded: string) => (isUserAndPassword(encoded) ? `${scheme} ${REDACTED}` : written));
  const withoutTokens = replacedWhereItMayStand(withoutBasics, '://', WEB_CREDENTIALS, (_written, scheme) => `${scheme}${REDACTED}@`);
  return replacedWhereItMayStand(withoutTokens, '://', ADDRESS_PASSWORDS, (_written, scheme) => `${scheme}${REDACTED}@`);
}

function withoutMarkupValues(text: string): string {
  const withoutElements = replacedWhereItMayStand(text, '</', XML_ELEMENTS, withoutSecretContent);
  return replacedWhereItMayStand(withoutElements, 'name="', MULTIPART_FIELDS, withoutSecretPart);
}

function withoutSecretContent(element: string, tag: string, localName: string, attributes: string | undefined, content: string): string {
  return isSensitiveName(localName) && content.trim() !== '' ? `<${tag}${attributes ?? ''}>${REDACTED}</${tag}>` : element;
}

// A multipart body is a form: its fields are judged as those of an address.
function withoutSecretPart(part: string, headers: string, name: string): string {
  return isSecretInAddress(name) ? `${headers}${REDACTED}` : part;
}

function withoutNamedValues(text: string): string {
  const withoutQuoted = replacedWhereItMayStand(text, ':', QUOTED_VALUES, withoutQuotedSecret, '=');
  const inQuotes = replacedWhereItMayStand(withoutQuoted, '?', QUOTED_ADDRESSES, withoutNamedPairs);
  const inAddresses = replacedWhereItMayStand(inQuotes, '?', ADDRESSES_IN_BRACKETS, withoutNamedPairs);
  return replacedWhereItMayStand(inAddresses, '=', NAMED_VALUES, withoutNamedSecret);
}

function withoutNamedPairs(_address: string, opened: string, before: string, query: string): string {
  return `${opened}${before}${`?${query}`.replace(NAMED_VALUES, withoutNamedSecret).slice(1)}`;
}

function withoutNamedSecret(pair: string, before: string, name: string): string {
  return isSecretInAddress(decoded(name)) ? `${before}${name}=${REDACTED}` : pair;
}

function withoutQuotedSecret(pair: string, ...matched: unknown[]): string {
  const { nameQuote, name, separator, quote } = matched.at(-1) as Record<'nameQuote' | 'name' | 'separator' | 'quote', string>;
  return isSensitiveName(name) ? `${nameQuote}${name}${nameQuote}${separator}${quote}${REDACTED}${quote}` : pair;
}

// Most texts a run writes hold none of the markers: the pattern is only searched where a match may stand.
function replacedWhereItMayStand(text: string, marker: string, pattern: RegExp, replacement: (written: string, ...groups: string[]) => string, otherMarker?: string): string {
  if (!text.includes(marker) && (otherMarker === undefined || !text.includes(otherMarker))) return text;
  return text.replace(pattern, replacement);
}

// A word after `Basic` is no credential: only the base64 of a user and a password, joined by a colon, is one.
function isUserAndPassword(encoded: string): boolean {
  if (encoded.length % 4 !== 0) return false;
  try {
    return /^[\x20-\x7e]+:[\x20-\x7e]*$/.test(atob(encoded));
  } catch {
    return false;
  }
}

function decoded(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

function jsonOf(text: string): object | undefined {
  const first = text.trimStart()[0];
  if (first !== '{' && first !== '[') return undefined;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed !== null && typeof parsed === 'object' ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function hasOwnSerialization(value: unknown): value is { toJSON: () => unknown } {
  return value !== null && typeof value === 'object' && typeof (value as { toJSON?: unknown }).toJSON === 'function';
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
