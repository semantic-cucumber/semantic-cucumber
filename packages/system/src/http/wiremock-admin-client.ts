/** What a mock answers with, from a file: text, or the bytes of an image or of a PDF. */
export type MockFileContent = string | Uint8Array;

/** A port like `SqlClient` and `MessageBusClient`: the library does not choose the project's client. */
export interface WiremockAdminClient {
  /** Where the server is, for a client that knows: two drivers of one address are one mock server. */
  readonly address?: string;
  getJson<T>(path: string): Promise<T>;
  postJson<T>(path: string, body: unknown): Promise<T>;
  /**
   * Replaces a mock by id, so that a growing setup ("the order has a parcel", then "it has these items") updates its
   * response instead of stacking two mappings of the same priority, where WireMock's insertion order would pick.
   */
  putJson<T>(path: string, body: unknown): Promise<T>;
  /** Lets the library remove only its own dynamic mocks between scenarios, without reloading the baseline each time. */
  deleteJson<T>(path: string): Promise<T>;
  /** Raw body for `PUT /__admin/files/<name>`, which a mapping's `bodyFileName` references: `putJson` would double-encode it. */
  putText(path: string, body: MockFileContent): Promise<void>;
}

export function fetchWiremockAdminClient(baseUrl: string): WiremockAdminClient {
  const call = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const response = await fetch(`${baseUrl}${path}`, init);

    // An error on an admin API means the mock is not the one we think: saying so beats an unreadable JSON two calls on.
    if (!response.ok) {
      throw new Error(`${baseUrl}${path} responded ${response.status} ${response.statusText}.`);
    }

    const text = await response.text();
    return (text === '' ? undefined : JSON.parse(text)) as T;
  };

  const write = <T>(method: 'POST' | 'PUT', path: string, body: unknown): Promise<T> =>
    call<T>(path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  return {
    address: baseUrl.replace(/\/+$/, ''),
    getJson: <T>(path: string) => call<T>(path),
    postJson: <T>(path: string, body: unknown) => write<T>('POST', path, body),
    putJson: <T>(path: string, body: unknown) => write<T>('PUT', path, body),
    deleteJson: <T>(path: string) => call<T>(path, { method: 'DELETE' }),
    // `fetch` wants `Uint8Array<ArrayBuffer>`, which a TypeScript older than 5.7 refuses in the declarations it reads.
    putText: (path: string, body: MockFileContent) => call<void>(path, { method: 'PUT', body: body as BodyInit }),
  };
}
