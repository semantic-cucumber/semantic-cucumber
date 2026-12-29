import type { MessageKey, Translate } from '../../i18n';
import type { SemanticOperation } from '../../vocabulary/steps/convention';
import { argumentsUntilClose, isFunctionExpression, readConstantValues, type WrittenArgument } from './constant-values';
import type { ProjectSources } from './project-sources';
import { lineAt } from './source-text';

/** A role, a reason, a scope or a way the analysis could not read: computed by a function, or not followed. */
export interface UnreadValue {
  readonly file: string;
  readonly line: number;
  readonly expression: string;
  readonly cause: 'call' | 'unfollowed';
}

/** What a declaration writes for the report beside its phrase, read to its value. */
export interface WrittenValues {
  readonly roleLabels?: readonly string[];
  readonly scopeLabel?: string;
  readonly authLabel?: string;
  readonly defaultWay?: string;
  readonly propertyName?: string;
  readonly ways: readonly string[];
  readonly unread: readonly UnreadValue[];
}

/** Where a declaration is written: its source, where its arguments resume after the phrase, and its chained body. */
export interface DeclarationSource {
  readonly content: string;
  readonly file: string;
  readonly relative: string;
  readonly argumentsFrom: number;
  readonly bodyFrom: number;
  readonly bodyTo: number;
  readonly sources?: ProjectSources;
}

export function readWrittenValues(operation: SemanticOperation | undefined, source: DeclarationSource): WrittenValues {
  const reader = new ValueReader(source);
  const after = argumentsUntilClose(source.content, source.argumentsFrom);
  switch (operation) {
    case 'ActorHasRoles': {
      const roleLabels = reader.roles(after);
      return { ...(roleLabels === undefined ? {} : { roleLabels }), ways: [], unread: reader.unread };
    }
    case 'ActorHasInvalidCredentials': {
      const authLabel = after.length >= 2 ? reader.label(after[0]) : undefined;
      return { ...(authLabel === undefined ? {} : { authLabel }), ways: [], unread: reader.unread };
    }
    case 'ActorHasAccessToScope':
    case 'ResourceInScope': {
      const labelled = operation === 'ResourceInScope' ? after.length === 1 : after.length >= 2;
      const scopeLabel = labelled ? reader.label(after[0]) : undefined;
      return { ...(scopeLabel === undefined ? {} : { scopeLabel }), ways: [], unread: reader.unread };
    }
    case 'ActorProperty': {
      const propertyName = reader.inPlacePropertyName(after[0]);
      return { ...(propertyName === undefined ? {} : { propertyName }), ways: [], unread: reader.unread };
    }
    case 'ActorPerforms':
    case 'ActorInteractsWithUI': {
      const defaultWay = after.length >= 2 ? reader.label(after[0]) : undefined;
      const ways = reader.ways();
      return { ...(defaultWay === undefined ? {} : { defaultWay }), ways, unread: reader.unread };
    }
    default:
      return { ways: [], unread: [] };
  }
}

class ValueReader {
  readonly unread: UnreadValue[] = [];

  constructor(private readonly source: DeclarationSource) {}

  /** The role list: always 2nd when a callback follows; alone, only an array or a constant that reads as one. */
  roles(after: readonly WrittenArgument[]): string[] | undefined {
    const [list] = after;
    if (list === undefined || isFunctionExpression(list.text)) return undefined;
    if (list.text.startsWith('[')) return this.arrayItems(list);
    const reading = readConstantValues(list.text, this.source.file, undefined, this.source.sources);
    if (after.length === 1 && reading.kind === 'unfollowed') return undefined;
    const read = this.valuesOf(list, reading);
    return read === undefined || read.length === 0 ? undefined : [...read];
  }

  /** Each item of an array read on its own, so that the one not read is named, not the whole list. */
  private arrayItems(list: WrittenArgument): string[] | undefined {
    const read: string[] = [];
    let complete = true;
    for (const item of argumentsUntilClose(this.source.content, list.offset + 1)) {
      if (item.text.trim() === '') continue;
      const element = item.text.startsWith('...') ? { text: item.text.slice(3).trim(), offset: item.offset + 3 } : item;
      const values = this.valuesOf(element, readConstantValues(element.text, this.source.file, undefined, this.source.sources));
      if (values === undefined) complete = false;
      else read.push(...values);
    }
    return complete ? read : undefined;
  }

  label(argument: WrittenArgument | undefined): string | undefined {
    if (argument === undefined || isFunctionExpression(argument.text)) return undefined;
    const read = this.valuesOf(argument, readConstantValues(argument.text, this.source.file, undefined, this.source.sources));
    return read?.length === 1 ? read[0] : undefined;
  }

  /** The `name` of a fact declared in place (`{ name, establish }`), read at the literal's top level only. */
  inPlacePropertyName(argument: WrittenArgument | undefined): string | undefined {
    if (argument === undefined || !argument.text.startsWith('{')) return undefined;
    const entry = argumentsUntilClose(this.source.content, argument.offset + 1).find((field) => /^name\s*:/.test(field.text));
    if (entry === undefined) return undefined;
    const key = /^name\s*:\s*/.exec(entry.text)![0];
    return this.label({ text: entry.text.slice(key.length), offset: entry.offset + key.length });
  }

  /** The label of each `.via(label, way)` chained to the declaration. */
  ways(): string[] {
    const { content, bodyFrom, bodyTo } = this.source;
    const body = content.slice(bodyFrom, bodyTo);
    return [...body.matchAll(/\.via\(/g)].flatMap((match) => {
      const after = argumentsUntilClose(content, bodyFrom + (match.index ?? 0) + match[0].length);
      const label = after.length >= 2 ? this.label(after[0]) : undefined;
      return label === undefined ? [] : [label];
    });
  }

  private valuesOf(argument: WrittenArgument, reading: ReturnType<typeof readConstantValues>): readonly string[] | undefined {
    if (reading.kind === 'values') return reading.values;
    this.unread.push({ file: this.source.relative, line: lineAt(this.source.content, argument.offset), expression: argument.text, cause: reading.kind });
    return undefined;
  }
}

/** The values a function computes, refused: each with its file and line, then what to write instead. */
export function describeComputedValues(unread: readonly UnreadValue[], translate: Translate<MessageKey>): string[] {
  return describe(unread.filter((value) => value.cause === 'call'), 'writtenValue.computed', 'writtenValue.computed.remedy', translate);
}

/** The values the analysis cannot follow, which the report misses. */
export function describeUnfollowedValues(unread: readonly UnreadValue[], translate: Translate<MessageKey>): string[] {
  return describe(unread.filter((value) => value.cause === 'unfollowed'), 'writtenValue.unfollowed', 'writtenValue.unfollowed.remedy', translate);
}

function describe(unread: readonly UnreadValue[], heading: MessageKey, remedy: MessageKey, translate: Translate<MessageKey>): string[] {
  if (unread.length === 0) return [];
  return [translate(heading, { count: unread.length }), ...unread.map((value) => `  ${value.file}:${value.line}  ${value.expression}`), translate(remedy)];
}
