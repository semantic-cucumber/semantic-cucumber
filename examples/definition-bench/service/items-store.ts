import pg from 'pg';

export type Item = { readonly id: string; readonly name: string };

/** The rows the service writes: `items` has a key, so a row can change; `journal` has none, its rows are only added. */
export class ItemsStore {
  private readonly pool: pg.Pool;

  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url });
  }

  async insert(item: Item): Promise<void> {
    await this.pool.query('INSERT INTO items (id, name) VALUES ($1, $2)', [item.id, item.name]);
  }

  async find(id: string): Promise<Item | undefined> {
    return (await this.pool.query<Item>('SELECT id, name FROM items WHERE id = $1', [id])).rows[0];
  }

  async rename(item: Item): Promise<void> {
    await this.pool.query('UPDATE items SET name = $2 WHERE id = $1', [item.id, item.name]);
  }

  async delete(id: string): Promise<void> {
    await this.pool.query('DELETE FROM items WHERE id = $1', [id]);
  }

  async journal(entry: string): Promise<void> {
    await this.pool.query('INSERT INTO journal (entry) VALUES ($1)', [entry]);
  }
}
