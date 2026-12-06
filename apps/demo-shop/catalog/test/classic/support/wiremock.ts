export type StubRequest = {
  method: string;
  urlPath?: string;
  urlPathPattern?: string;
  headers?: Record<string, { equalTo: string }>;
  bodyPatterns?: { equalToJson: unknown; ignoreExtraElements: boolean }[];
};

export type StubResponse = { status: number; jsonBody?: unknown };

export type RecordedRequest = { method: string; url: string; body: string };

export type RequestFilter = { method: string; urlPath?: string; urlPathPattern?: string };

/** The admin API of the WireMock that stands for every partner orders calls. */
export class WireMock {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  /** Removes the stubs and the request journal. */
  async reset(): Promise<void> {
    await this.admin('POST', '/__admin/reset');
  }

  async stub(request: StubRequest, response: StubResponse): Promise<void> {
    await this.admin('POST', '/__admin/mappings', {
      request,
      response: { ...response, headers: { 'Content-Type': 'application/json' } },
    });
  }

  async requestsMatching(filter: RequestFilter): Promise<RecordedRequest[]> {
    const found = (await this.admin('POST', '/__admin/requests/find', filter)) as { requests: RecordedRequest[] };
    return found.requests;
  }

  private async admin(method: string, path: string, body?: unknown): Promise<unknown> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`WireMock ${method} ${path} answered ${response.status}: ${await response.text()}`);
    const text = await response.text();
    return text === '' ? undefined : JSON.parse(text);
  }
}
