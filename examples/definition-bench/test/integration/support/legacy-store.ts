import pg from 'pg';

// The suite as it was before its migration reads the database and calls the service itself, as legacy suites do.
const pool = new pg.Pool({ connectionString: process.env['DATABASE_URL'] ?? 'postgres://bench:bench@localhost:5439/bench' });
const benchUrl = process.env['BENCH_URL'] ?? 'http://localhost:3930';

export async function itemsWithId(id: string): Promise<{ id: string; name: string }[]> {
  return (await pool.query<{ id: string; name: string }>('SELECT id, name FROM items WHERE id = $1', [id])).rows;
}

export async function insertedItem(id: string, name: string): Promise<void> {
  await pool.query('INSERT INTO items (id, name) VALUES ($1, $2)', [id, name]);
}

export async function journalEntries(): Promise<string[]> {
  return (await pool.query<{ entry: string }>('SELECT entry FROM journal')).rows.map((row) => row.entry);
}

export type BenchAnswer = { status: number; body: Record<string, unknown> };

/** What a legacy step keeps for the next: the answer of the last call, as Cucumber's world holds it. */
export type LegacyWorld = { answer?: BenchAnswer; known?: string };

export async function postedToBench(route: string, body: Record<string, string>): Promise<BenchAnswer> {
  const response = await fetch(`${benchUrl}${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: response.status, body: (await response.json().catch(() => ({}))) as Record<string, unknown> };
}
