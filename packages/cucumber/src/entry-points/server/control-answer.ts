/** What a control route answers: the server writes it as is. */
export interface ControlAnswer {
  readonly status: number;
  readonly body?: string;
  readonly contentType?: string;
  /** How long a browser may keep the answer; none, it keeps nothing. */
  readonly cacheControl?: string;
}

/** The fields a control request sent, as a JSON object. */
export type BodyFields = Readonly<Record<string, unknown>>;

const NOT_A_JSON_OBJECT: ControlAnswer = { status: 400, body: 'a JSON object expected' };

/** The fields of a JSON object; none for an empty body; undefined for anything else. */
export function parsedBody(body: string): BodyFields | undefined {
  if (body === '') return {};
  try {
    const parsed: unknown = JSON.parse(body);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as BodyFields) : undefined;
  } catch {
    return undefined;
  }
}

/** A handler that reads fields: a body that is no JSON object is answered 400 before it is called. */
export function withFields<Answer>(handle: (fields: BodyFields) => Answer): (body: string) => Answer | ControlAnswer {
  return (body) => {
    const fields = parsedBody(body);
    return fields === undefined ? NOT_A_JSON_OBJECT : handle(fields);
  };
}

export function jsonAnswer(value: unknown): ControlAnswer {
  return { status: 200, body: JSON.stringify(value), contentType: 'application/json; charset=utf-8' };
}

/** One server holds every project: a handler failing unexpectedly answers its request, and the server goes on. */
export function answerToFailure(error: unknown): ControlAnswer {
  return { status: 500, body: error instanceof Error ? error.message : String(error) };
}
