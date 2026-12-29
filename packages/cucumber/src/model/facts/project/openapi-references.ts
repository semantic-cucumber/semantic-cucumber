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

/** Where a reference leads. Two references to one place share its `address`. */
interface ReferenceTarget {
  readonly address: string;
  readonly content: unknown;
  readonly document: LocatedDocument;
}

/**
 * An object of a document, or the one its `$ref` leads to, whatever the number of references on the way. What is
 * written beside a `$ref` is kept, and wins. None when it leads nowhere, or back to itself,
 * with nothing beside it.
 */
export function referencedContent(written: unknown, document: LocatedDocument, documents?: ReferencedDocuments, followed: readonly string[] = []): ReferencedContent | undefined {
  if (!isObject(written)) return undefined;
  const { $ref: reference, ...beside } = written;
  if (typeof reference !== 'string') return { content: written, document };

  const target = targetOf(reference, document, documents);
  const isFollowable = target !== undefined && !followed.includes(target.address);
  const found = isFollowable ? referencedContent(target.content, target.document, documents, [...followed, target.address]) : undefined;
  if (found !== undefined) return { ...found, content: { ...found.content, ...beside } };
  return Object.keys(beside).length === 0 ? undefined : { content: beside, document };
}

function targetOf(reference: string, referringDocument: LocatedDocument, documents?: ReferencedDocuments): ReferenceTarget | undefined {
  const [file = '', pointer = ''] = reference.split('#', 2);
  const document = file === '' ? referringDocument : documents?.open(decoded(file), referringDocument.location);
  if (document === undefined) return undefined;
  return { address: `${document.location}#${pointer}`, content: contentAt(pointer, document.content), document };
}

/** What a JSON pointer names in a document: `/components/pathItems/Orders`. */
function contentAt(pointer: string, content: unknown): unknown {
  let inside = content;
  for (const key of pointerSegments(pointer)) {
    if (!isObject(inside) || !Object.hasOwn(inside, key)) return undefined;
    inside = inside[key];
  }
  return inside;
}

function pointerSegments(pointer: string): string[] {
  return pointer.split('/').slice(1).map(unescapedSegment);
}

/** In a JSON pointer, `~1` stands for a slash and `~0` for a tilde. */
function unescapedSegment(segment: string): string {
  return decoded(segment).replace(/~1/g, '/').replace(/~0/g, '~');
}

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object';
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
