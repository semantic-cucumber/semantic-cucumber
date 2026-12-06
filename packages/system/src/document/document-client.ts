import type { Where } from '../sql/where';

/** A document as the store holds it: nested objects and arrays included. */
export type Document = Record<string, unknown>;

/**
 * The technical access to a document database, reduced to what an observation and a scenario
 * setup need. A port: Mongo fills it, and so can any store of nested documents — the driver
 * never sees the engine's own query language.
 *
 * A filter is a set of equalities; a dotted key follows a path into nested documents
 * (`{ 'shipment.order_id': 'O-1' }`).
 */
export interface DocumentClient {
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
