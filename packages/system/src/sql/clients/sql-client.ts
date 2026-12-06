/** A `Date` reaches a date column as the engine's driver writes one: no text format chosen here. */
export type SqlValue = string | number | boolean | null | Date;

export type Row = Record<string, unknown>;

/** A port so the library never picks the project's driver, and `MySqlDriver` is testable without docker. */
export interface SqlClient {
  query(sql: string, params: readonly SqlValue[]): Promise<Row[]>;
  close(): Promise<void>;
}
