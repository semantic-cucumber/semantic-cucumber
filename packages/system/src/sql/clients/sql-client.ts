import type { Adapters } from '../../adapters';
/** A `Date` reaches a date column as the engine's driver writes one: no text format chosen here. */
export type SqlValue = string | number | boolean | null | Date;

export type Row = Record<string, unknown>;

export interface SqlClientShape {
  query(sql: string, params: readonly SqlValue[]): Promise<Row[]>;
  close(): Promise<void>;
}

export type SqlClient = Adapters.SqlClient;
