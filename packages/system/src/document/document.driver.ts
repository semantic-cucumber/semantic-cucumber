import type { Document, DocumentClient } from './document-client';
import { SliceObservable, type RowKey } from '../sql/slice';
import type { StateObservable } from '../core/state';
import type { Where } from '../sql/where';

/** The document counterpart of `SqlDriver`: nested documents, filtered by path (`{ 'product.warehouse_id': … }`). */
export class DocumentDriver {
  /** @internal */
  static of(client: DocumentClient): DocumentDriver {
    return new DocumentDriver(client);
  }

  private constructor(private readonly client: DocumentClient) {}

  get engine(): string {
    return this.client.engine;
  }

  /** Filtered by equalities. */
  async rows<D extends Document = Document>(collection: string, where: Where = {}): Promise<D[]> {
    return (await this.client.find(collection, where)) as D[];
  }

  insert(collection: string, document: Document): Promise<void> {
    return this.client.insert(collection, document);
  }

  /** To prepare a scenario, never to observe one. */
  deleteAll(collection: string, where: Where = {}): Promise<void> {
    return this.client.deleteAll(collection, where);
  }

  table<D extends Document = Document>(collection: string, where: Where = {}, key?: RowKey<D>): StateObservable<D> {
    const fingerprint = this.client.fingerprint?.bind(this.client);
    return new SliceObservable<D>(
      `${this.client.engine}:${collection}`,
      () => this.rows<D>(collection, where),
      key,
      fingerprint === undefined ? undefined : () => fingerprint(collection, where),
    );
  }

  /** @internal */
  close(): Promise<void> {
    return this.client.close();
  }
}
