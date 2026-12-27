/** A document, and where it lies: what the references it writes are relative to. */
export interface LocatedDocument {
  readonly content: unknown;
  readonly location: string;
}

/** The documents an OpenAPI one may refer to, from where it lies itself. */
export interface ReferencedDocuments {
  readonly location: string;
  /** The document at `reference`, written in the one at `from`; undefined when it cannot be read. */
  open(reference: string, from: string): LocatedDocument | undefined;
}

export interface ReferencedContent {
  readonly content: Readonly<Record<string, unknown>>;
  /** Where the content is written: its own references start from there. */
  readonly document: LocatedDocument;
}

/**
 * An object of a document, or the one its `$ref` leads to, whatever the number of references on the way. What is
 * written beside a `$ref` is kept, and wins. None when it leads nowhere, or back to itself.
 */
export function referencedContent(written: unknown, document: LocatedDocument, documents: ReferencedDocuments | undefined, followed: readonly string[] = []): ReferencedContent | undefined {
  if (written === null || typeof written !== 'object') return undefined;
  const { $ref: reference, ...beside } = written as Record<string, unknown>;
  if (typeof reference !== 'string') return { content: written as Record<string, unknown>, document };

  const [address = '', pointer = ''] = reference.split('#', 2);
  const target = address === '' ? document : documents?.open(decoded(address), document.location);
  const step = `${target?.location}#${pointer}`;
  if (target === undefined || followed.includes(step)) return undefined;
  const found = referencedContent(pointed(target.content, pointer), target, documents, [...followed, step]);
  return found === undefined ? undefined : { ...found, content: { ...found.content, ...beside } };
}

/** What a JSON pointer names in a document: `/components/pathItems/Orders`, `~1` standing for a slash and `~0` for a tilde. */
function pointed(content: unknown, pointer: string): unknown {
  return pointer
    .split('/')
    .slice(1)
    .map((key) => decoded(key).replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce<unknown>((inside, key) => (inside !== null && typeof inside === 'object' && Object.hasOwn(inside, key) ? (inside as Record<string, unknown>)[key] : undefined), content);
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
