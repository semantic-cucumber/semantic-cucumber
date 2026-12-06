import type { DatabaseSync } from 'node:sqlite';

/** A request as the suite's transport hands it over. */
export interface LibraryRequest {
  readonly method: string;
  readonly path: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: unknown;
}

const JSON_HEADERS = { 'content-type': 'application/json' };

export interface LibraryResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
}

/**
 * The service under test: a lending desk that records its loans in SQLite. It runs in the process
 * of the suite, behind the transport, so that the example needs neither a port nor a container —
 * the engine reads the same file as a service would over the network.
 */
export class Library {
  private readonly database: DatabaseSync;

  constructor(path: string) {
    const driver = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
    this.database = new driver.DatabaseSync(path);
    this.database.exec('PRAGMA busy_timeout = 2000');
    this.database.exec(
      'CREATE TABLE IF NOT EXISTS loans (id INTEGER PRIMARY KEY AUTOINCREMENT, book TEXT NOT NULL, member TEXT NOT NULL, details TEXT)',
    );
  }

  async handle(request: LibraryRequest): Promise<LibraryResponse> {
    if (request.method === 'POST' && request.path === '/loans') return this.lend(request);
    return { status: 404, headers: JSON_HEADERS, body: { error: `No route for ${request.method} ${request.path}.` } };
  }

  // A book is lent to one member at a time; the member is whoever the desk recognised.
  private lend(request: LibraryRequest): LibraryResponse {
    const member = request.headers['X-Member'];
    if (member === undefined || member === '') return { status: 401, headers: JSON_HEADERS, body: { error: 'Who is borrowing?' } };

    const book = (request.body as { book?: unknown } | undefined)?.book;
    if (typeof book !== 'string' || book === '') return { status: 400, headers: JSON_HEADERS, body: { error: 'Which book?' } };

    const lent = this.database.prepare('SELECT id FROM loans WHERE book = ?').get(book);
    if (lent !== undefined) return { status: 409, headers: JSON_HEADERS, body: { error: `"${book}" is already lent.` } };

    const recorded = this.database
      .prepare('INSERT INTO loans (book, member, details) VALUES (?, ?, ?)')
      .run(book, member, JSON.stringify({ desk: 'main', weeks: 3 }));
    return { status: 201, headers: JSON_HEADERS, body: { id: Number(recorded.lastInsertRowid) } };
  }

  close(): void {
    this.database.close();
  }
}
