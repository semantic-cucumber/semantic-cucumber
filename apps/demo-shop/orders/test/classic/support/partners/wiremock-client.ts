export interface StubbedResponse {
  readonly status: number;
  readonly jsonBody?: unknown;
}

export interface RecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
}

interface JournalEntry {
  readonly request: { readonly method: string; readonly url: string; readonly headers?: Record<string, string>; readonly body?: string };
}

/** The admin API of the WireMock that stands for every partner orders calls over HTTP. */
export class WireMockClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  /** Forgets every stub and every recorded request. */
  async reset(): Promise<void> {
    await this.admin('POST', '/__admin/reset');
  }

  async stub(method: string, urlPathPattern: string, response: StubbedResponse): Promise<void> {
    await this.admin('POST', '/__admin/mappings', {
      request: { method, urlPathPattern },
      response: {
        status: response.status,
        ...(response.jsonBody === undefined ? {} : { jsonBody: response.jsonBody }),
        headers: { 'Content-Type': 'application/json' },
      },
    });
  }

  async recordedRequests(): Promise<RecordedRequest[]> {
    const journal = (await this.admin('GET', '/__admin/requests')) as { requests: JournalEntry[] };
    return journal.requests.map(({ request }) => ({
      method: request.method,
      path: new URL(request.url, 'http://partners').pathname,
      headers: request.headers ?? {},
      body: parseBody(request.body),
    }));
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

function parseBody(body: string | undefined): unknown {
  if (body === undefined || body === '') return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}
