import path from 'node:path';
import { pascalCase } from '../planning/naming';
import { addImport } from '../source/source-edits';
import { quoted, sourceStyleOf } from '../source/source-style';

const LIBRARY = '@semantic-cucumber/cucumber';

/** An event declared on the way, in the file of the service that publishes it. */
export interface NewEvent {
  /** Its file under `semantics/messages/`. */
  readonly producer: string;
  readonly topic: string;
  /** Its name on the wire, `StockLow`, and of its payload type. */
  readonly id: string;
  /** The constant use cases and steps import. */
  readonly name: string;
  readonly factory?: string;
}

export function eventsFileOf(producer: string, semanticsDir: string): string {
  return path.join(semanticsDir, 'messages', `${producer}.ts`);
}

/** The producer's file with the event at its end, started when new; its payload type declared empty, unless the file has it. */
export function withEventDeclared(before: string | undefined, event: NewEvent): string {
  const style = sourceStyleOf(before ?? '');
  const payload = pascalCase(event.id);
  const declaresPayload = new RegExp(String.raw`\b(?:interface|type)\s+${payload}\b`).test(before ?? '');
  const address = [`topic: ${quoted(event.topic, style)}`, `name: ${quoted(event.id, style)}`, ...(event.factory === undefined ? [] : [`factory: ${quoted(event.factory, style)}`])].join(', ');
  const declaration = [...(declaresPayload ? [] : [`export interface ${payload} {}`, '']), `export const ${event.name} = Messages.create<${payload}>({ ${address} });`].join('\n');
  const source = addImport(before ?? '', 'Messages', LIBRARY);
  return `${source.trimEnd()}\n\n${declaration}\n`;
}
