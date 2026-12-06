import type { SqlValue } from './clients/sql-client';
import { mysqlDialect, type SqlDialect } from './clients/sql-dialect';

/** A dotted key (`payload.status`) follows a path in a JSON column, like a document filter: one syntax. */
export type Where = Readonly<Record<string, SqlValue>>;

export interface Condition {
  readonly clause: string;
  readonly values: SqlValue[];
}

/**
 * Identifiers cannot be parameterized by the protocol, so they are validated and refused rather than escaped: a test
 * suite writes its table names literally. `firstPosition` numbers the parameters after those before the clause (a `SET`).
 */
export function compileWhere(where: Where, dialect: SqlDialect = mysqlDialect, firstPosition = 1): Condition {
  const entries = Object.entries(where);
  if (entries.length === 0) return { clause: '', values: [] };

  // `col = NULL` is never true: a null asks for IS NULL, and takes no placeholder.
  const values: SqlValue[] = [];
  const clause = entries
    .map(([key, value]) => {
      const expression = filteredExpression(key, dialect);
      if (value === null) return `${expression} IS NULL`;
      values.push(value);
      return `${expression} = ${dialect.placeholder(firstPosition + values.length - 1)}`;
    })
    .join(' AND ');
  return { clause: ` WHERE ${clause}`, values };
}

/** A column, or the text at a path inside a JSON column — each segment checked as an identifier. */
function filteredExpression(key: string, dialect: SqlDialect): string {
  const [column, ...path] = key.split('.');
  const quoted = quote(column as string, dialect);
  if (path.length === 0) return quoted;
  for (const segment of path) checkIdentifier(segment);
  return dialect.jsonText(quoted, path);
}

/** A table name, `table` or `base.table` — another base (MySQL) or schema (Postgres), read through the same connection. */
export interface TableName {
  readonly base?: string;
  readonly table: string;
}

export function tableNameOf(name: string): TableName {
  const parts = name.split('.');
  if (parts.length > 2) throw notAnIdentifier(name);
  for (const part of parts) checkIdentifier(part);
  return parts.length === 2 ? { base: parts[0] as string, table: parts[1] as string } : { table: name };
}

/** Quotes a table name, each part checked: `inventory.stock` → `` `inventory`.`stock` ``. */
export function quoteTable(name: string, dialect: SqlDialect = mysqlDialect): string {
  const { base, table } = tableNameOf(name);
  return base === undefined ? quote(table, dialect) : `${quote(base, dialect)}.${quote(table, dialect)}`;
}

export function quote(identifier: string, dialect: SqlDialect = mysqlDialect): string {
  checkIdentifier(identifier);
  return dialect.quoteIdentifier(identifier);
}

function checkIdentifier(identifier: string): void {
  if (!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(identifier)) throw notAnIdentifier(identifier);
}

function notAnIdentifier(identifier: string): Error {
  return new Error(
    `"${identifier}" is not a table or column name. ` +
      'An observation names its tables literally; nothing here may come from the Gherkin.',
  );
}
