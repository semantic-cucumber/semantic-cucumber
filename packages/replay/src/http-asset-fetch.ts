const MAX_REDIRECTS = 5;

export interface FetchedAsset {
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

/** A redirect to an origin the browser has not reached yet: the download waits for it, or ends missing. */
export interface RedirectAwaitingOrigin {
  readonly awaitsOriginOf: string;
}

export type FetchOutcome = FetchedAsset | RedirectAwaitingOrigin | undefined;

/** Downloads one asset, or `undefined` when it cannot be obtained. */
export type FetchAsset = (url: string) => Promise<FetchOutcome>;

export interface HttpFetchRules {
  readonly mayFollow: (url: string) => boolean;
  readonly maxBytes: number;
}

/** The origin of an address Node may download, an `http` or `https` one; `undefined` for any other. */
export function httpOriginOf(url: string): string | undefined {
  try {
    const { protocol, origin } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? origin : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchAssetOverHttp(url: string, rules: HttpFetchRules, redirectsLeft = MAX_REDIRECTS): Promise<FetchOutcome> {
  const response = await fetch(url, { redirect: 'manual' });
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('location');
    await response.body?.cancel();
    if (location === null || redirectsLeft === 0) return undefined;
    const next = new URL(location, url).href;
    return rules.mayFollow(next) ? fetchAssetOverHttp(next, rules, redirectsLeft - 1) : { awaitsOriginOf: next };
  }
  if (!response.ok) return undefined;
  const bytes = await bodyWithin(response, rules.maxBytes);
  if (bytes === undefined) return undefined;
  return { contentType: response.headers.get('content-type') ?? 'application/octet-stream', bytes };
}

// Read piece by piece: a body is given up as soon as it passes the size, never held whole first.
async function bodyWithin(response: Response, maxBytes: number): Promise<Uint8Array | undefined> {
  if (response.body === null) return new Uint8Array();
  const pieces: Uint8Array[] = [];
  let size = 0;
  for await (const piece of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += piece.length;
    if (size > maxBytes) return undefined;
    pieces.push(piece);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const piece of pieces) {
    bytes.set(piece, offset);
    offset += piece.length;
  }
  return bytes;
}
