type SpanAttributes = Readonly<Record<string, string | number | boolean>>;

/** The data-writing verbs: the box captures what changed, never what a SELECT read. */
export const SQL_WRITE_VERBS: readonly string[] = ['insert', 'update', 'delete', 'merge'];

/**
 * The lower-cased first word of the statement: the OTel operation attribute when present,
 * else the query text, else the span name (often « SELECT shop.orders »).
 */
export function sqlVerb(attributes: SpanAttributes, spanName: string): string {
  const source =
    attributes['db.operation.name'] || attributes['db.operation'] || attributes['db.query.text'] || spanName || '';
  return String(source).trimStart().split(/\s+/, 1)[0]?.toLowerCase() ?? '';
}

export function sqlTable(attributes: SpanAttributes): string | undefined {
  const sql = String(attributes['db.query.text'] ?? '').toLowerCase();
  // A table qualified by its base (`audit.order_events`) keeps it: cut at the dot, two bases would read alike.
  return /\b(?:from|into|update|join)\s+`?([a-z0-9_.]+)`?/.exec(sql)?.[1];
}

/**
 * The exact rows an INSERT wrote, zipping the statement's columns with the bound values
 * captured per span (`db.query.parameters`). Undefined when the statement is not a simple,
 * usable INSERT — the caller then falls back to coarser data.
 */
export function insertedRows(
  attributes: SpanAttributes,
  spanName: string,
): Record<string, unknown>[] | undefined {
  if (sqlVerb(attributes, spanName) !== 'insert') return undefined;
  let values: unknown;
  try {
    values = JSON.parse(String(attributes['db.query.parameters'] ?? ''));
  } catch {
    return undefined;
  }
  if (!Array.isArray(values) || values.length === 0) return undefined;
  const columnList = /insert\s+into\s+`?[a-z0-9_.]+`?\s*\(([^)]*)\)/i.exec(String(attributes['db.query.text'] ?? ''));
  if (!columnList?.[1]) return undefined;
  const columns = columnList[1]
    .split(',')
    .map((column) => column.trim().replace(/`/g, ''))
    .filter(Boolean);
  // A multiple of the column count is a batch insert; anything else cannot be zipped safely.
  if (columns.length === 0 || values.length % columns.length !== 0) return undefined;
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; offset < values.length; offset += columns.length) {
    rows.push(Object.fromEntries(columns.map((column, position) => [column, values[offset + position]])));
  }
  return rows;
}
