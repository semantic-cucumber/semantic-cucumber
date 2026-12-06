/** How a seed reads a DataTable cell: by the family of its column's type, never by the look of the cell. */
export type ColumnType = 'string' | 'number' | 'boolean' | 'json' | 'date';

/** The type of each property of an entry, declared where the engine's catalog says nothing or says it wrong. */
export type ColumnTypes<R> = { readonly [P in keyof R]?: ColumnType };

const SQL_FAMILIES: readonly (readonly [RegExp, ColumnType])[] = [
  // MySQL's BOOLEAN is a TINYINT(1): read first, or it would fall into the integers.
  [/^(tinyint\(1\)|bool|boolean)(?!\w)/, 'boolean'],
  [/^(tinyint|smallint|mediumint|int|integer|bigint|decimal|numeric|float|double|real)(?!\w)/, 'number'],
  [/^jsonb?\b/, 'json'],
  [/^(date|datetime|timestamp)(?!\w)/, 'date'],
];

/** `tinyint(1)`, `bigint unsigned`, `timestamp without time zone`, as an engine's catalog writes them. */
export function columnTypeOfSql(declared: string): ColumnType {
  const type = declared.trim().toLowerCase();
  return SQL_FAMILIES.find(([pattern]) => pattern.test(type))?.[1] ?? 'string';
}
