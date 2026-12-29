import type { Adapters } from '../adapters';
import type { Where } from '../sql/where';

export type Document = Adapters.StoredDocument;

export interface DocumentClientShape {
  /** The engine's name, for diagnostics: `mongo`. */
  readonly engine: string;
  find(collection: string, where: Where): Promise<Document[]>;
  insert(collection: string, document: Document): Promise<void>;
  deleteAll(collection: string, where: Where): Promise<void>;
  /**
   * A cheap change signal for the documents a filter selects — a count and an order-independent
   * content hash, computed by the store. Optional: without it, a watched collection is read whole.
   */
  fingerprint?(collection: string, where: Where): Promise<string>;
  close(): Promise<void>;
}

export type DocumentClient = Adapters.DocumentClient;
