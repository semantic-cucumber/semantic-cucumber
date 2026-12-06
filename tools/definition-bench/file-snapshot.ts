import fs from 'node:fs';

export interface FileSnapshot {
  restore(): void;
}

/** The files as they are now, to put back once a case has written over them: a migration rewrites the bench's own steps. */
export function snapshotOf(files: Iterable<string>): FileSnapshot {
  const texts = new Map([...files].map((file) => [file, fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined] as const));
  return {
    restore() {
      for (const [file, text] of texts) {
        if (text === undefined) fs.rmSync(file, { force: true });
        else fs.writeFileSync(file, text);
      }
    },
  };
}
