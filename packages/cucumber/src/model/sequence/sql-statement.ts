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

// As each engine quotes a name: `orders`, "orders", [orders], or bare.
const NAME = String.raw`(?:\x60[^\x60]+\x60|"(?:[^"]|"")+"|\[[^\]]+\]|[\p{L}\p{N}_$#]+)`;
// SQL Server leaves out the schema between two dots: `shop..orders`.
const QUALIFIED_NAME = String.raw`${NAME}(?:(?:\s*\.)+\s*${NAME})*`;
const TARGET_TABLE = new RegExp(String.raw`\b(?:from|into|update|join)\s+(${QUALIFIED_NAME})`, 'iu');
const INSERTED_COLUMNS = new RegExp(String.raw`\binsert\s+into\s+${QUALIFIED_NAME}\s*\(([^)]*)\)`, 'iu');

// `EXTRACT(YEAR FROM created_at)`, `status IS DISTINCT FROM previous_status`: a column follows, not a table.
// Parentheses are followed one level deep, but for a subquery, which names the table.
const ARGUMENTS_BEFORE_FROM = String.raw`(?:'[^']*'|[^()']|\((?!\s*select\b)[^()]*\))*?`;
const CALL_UP_TO_FROM = String.raw`(?:extract|trim|substr|substring|overlay)\s*\(${ARGUMENTS_BEFORE_FROM}\bfrom`;
const FROM_OF_AN_EXPRESSION = new RegExp(String.raw`\b(?:${CALL_UP_TO_FROM}|is\s+(?:not\s+)?distinct\s+from)\b`, 'giu');

/** A name as its table or its column bears it, out of its quotes; a qualified one keeps its dots. */
function unquoted(name: string): string {
  return name.replace(new RegExp(String.raw`${NAME}|\s+`, 'gu'), (part) => (part.trim() === '' ? '' : withoutQuotes(part)));
}

function withoutQuotes(part: string): string {
  return part.replace(/^[`"[]|[`"\]]$/g, '').replace(/""/g, '"');
}

export function sqlTable(attributes: SpanAttributes): string | undefined {
  // A table qualified by its base (`audit.order_events`) keeps it: cut at the dot, two bases would read alike.
  const statement = String(attributes['db.query.text'] ?? '').replace(FROM_OF_AN_EXPRESSION, ' ');
  const table = TARGET_TABLE.exec(statement)?.[1];
  return table === undefined ? undefined : unquoted(table).toLowerCase();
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
  const columnList = INSERTED_COLUMNS.exec(String(attributes['db.query.text'] ?? ''));
  if (!columnList?.[1]) return undefined;
  const columns = columnList[1]
    .split(',')
    .map((column) => unquoted(column.trim()))
    .filter(Boolean);
  // A multiple of the column count is a batch insert; anything else cannot be zipped safely.
  if (columns.length === 0 || values.length % columns.length !== 0) return undefined;
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; offset < values.length; offset += columns.length) {
    rows.push(Object.fromEntries(columns.map((column, position) => [column, values[offset + position]])));
  }
  return rows;
}
