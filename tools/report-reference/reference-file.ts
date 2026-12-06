import fs from 'node:fs';
import path from 'node:path';

/** The facts of a report accepted as true, committed with the corpus they describe. */
export interface ReferenceFile {
  readonly version: 1;
  readonly project: string | null;
  readonly facts: readonly string[];
}

export function writeReference(file: string, reference: ReferenceFile): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(reference, null, 2)}\n`);
}

export function readReference(file: string): ReferenceFile {
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ReferenceFile>;
  if (parsed.version !== 1 || !Array.isArray(parsed.facts)) {
    throw new Error(`${file} is not a report reference (expected version 1 and a list of facts).`);
  }
  return { version: 1, project: parsed.project ?? null, facts: parsed.facts };
}
