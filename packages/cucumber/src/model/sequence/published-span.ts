import type { SequenceSpanRecord } from '@semantic-cucumber/sequence-format';
import type { WithoutMachineFolders } from '../../support/text/machine-folders';
import { isSensitiveName, REDACTED, withoutSecrets } from '@semantic-cucumber/system/internal';

const BOUND_VALUES = 'db.query.parameters';

// The values bound to a statement are positional: only the statement tells that one of them is a secret.
export function withoutBoundSecrets(attributes: SequenceSpanRecord['attributes']): SequenceSpanRecord['attributes'] {
  if (attributes[BOUND_VALUES] === undefined) return attributes;
  const identifiers = String(attributes['db.query.text'] ?? '').match(/[A-Za-z_]\w*/g) ?? [];
  return identifiers.some(isSensitiveName) ? { ...attributes, [BOUND_VALUES]: REDACTED } : attributes;
}

/** A line of the trace as the run publishes it: kept as written when it holds no secret and names no folder of the machine. */
export function publishedTraceLine(line: string, withoutFolders: WithoutMachineFolders): string {
  const parsed = jsonLineOf(line);
  if (parsed === undefined) return withoutFolders(withoutSecrets(line));
  const published = JSON.stringify(withoutFolders(withoutSecrets(withBoundSecretsMasked(parsed))));
  return published === JSON.stringify(parsed) ? line : published;
}

function withBoundSecretsMasked(line: Record<string, unknown>): Record<string, unknown> {
  const span = line['span'];
  if (!isRecord(span) || !isRecord(span['attributes'])) return line;
  return { ...line, span: { ...span, attributes: withoutBoundSecrets(span['attributes'] as SequenceSpanRecord['attributes']) } };
}

function jsonLineOf(line: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(line);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
