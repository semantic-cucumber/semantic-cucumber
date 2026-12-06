/**
 * Only what cannot say that someone else has something: a zero, a false or a nested object, even of empty fields,
 * already tell that a resource exists. Whatever the rule cannot read, a blob or an instance of a class, holds
 * something as far as it knows.
 */
export function isEmptyResponseBody(body: unknown): boolean {
  if (isBlank(body)) return true;
  if (Array.isArray(body)) return body.length === 0;
  if (ArrayBuffer.isView(body) || body instanceof ArrayBuffer) return body.byteLength === 0;
  if (!isPlainObject(body)) return false;
  const fields = Object.values(body);
  if (fields.every(isBlank)) return true;
  return fields.length === 1 && Array.isArray(fields[0]) && fields[0].length === 0;
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
