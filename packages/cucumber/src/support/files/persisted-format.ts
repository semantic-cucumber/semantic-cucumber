/** A kind of file the library keeps from one version to the next: its number, and how the former ones become it. */
export interface PersistedFormat {
  readonly current: number;
  /** None for a content that says no number, which its reader judges by itself. */
  readonly numberOf: (content: unknown) => number | undefined;
  /** By number, the step to the next one. A number without a step was given up: the file is written again, not read. */
  readonly steps?: Readonly<Record<number, (content: unknown) => unknown>>;
}

/** What wrote the content first: kept through the steps, so that a page can say how old a point is. */
export interface WrittenBy {
  readonly format: number;
  readonly libraryVersion?: string;
}

export type FormatReading =
  | { readonly kind: 'read'; readonly content: unknown; readonly writtenBy: WrittenBy }
  | { readonly kind: 'newer' | 'older'; readonly format: number }
  | { readonly kind: 'unnumbered' };

/** Reads a content of any version; nothing is written: the file keeps the form its version gave it. */
export function readFormat(content: unknown, format: PersistedFormat): FormatReading {
  const written = format.numberOf(content);
  if (written === undefined) return { kind: 'unnumbered' };
  if (written > format.current) return { kind: 'newer', format: written };
  let migrated = content;
  for (let number = written; number < format.current; number += 1) {
    const step = format.steps?.[number];
    if (step === undefined) return { kind: 'older', format: written };
    migrated = step(migrated);
  }
  return { kind: 'read', content: migrated, writtenBy: { format: written, ...libraryVersionIn(migrated) } };
}

function libraryVersionIn(content: unknown): Pick<WrittenBy, 'libraryVersion'> {
  const { libraryVersion } = content as { readonly libraryVersion?: unknown };
  return typeof libraryVersion === 'string' ? { libraryVersion } : {};
}

export function numberIn(content: unknown, field: string): number | undefined {
  const value = (content as Record<string, unknown> | null | undefined)?.[field];
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined;
}
