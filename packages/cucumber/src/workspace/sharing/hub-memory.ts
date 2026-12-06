import fs from 'node:fs';
import path from 'node:path';

/** What this machine knows of a repository from its own exchanges with it. */
export interface Remembered {
  /** The commit the repository stood on after this machine last published or fetched: another one is news. */
  readonly head?: string;
  /** The build of the library that rendered the pages this machine last published: another one renders them anew. */
  readonly build?: string;
}

/** What this machine remembers of each repository, kept beside its store. */
export class HubMemory {
  private readonly file: string;

  constructor(storeRoot: string) {
    this.file = path.join(storeRoot, 'known-heads.json');
  }

  of(url: string): Remembered {
    const kept = this.read()[url];
    // Written by the version before the build was kept: a commit alone.
    return typeof kept === 'string' ? { head: kept } : (kept ?? {});
  }

  remember(url: string, learnt: Remembered): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, `${JSON.stringify({ ...this.read(), [url]: { ...this.of(url), ...learnt } }, null, 2)}\n`);
  }

  private read(): Record<string, Remembered | string> {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8')) as Record<string, Remembered | string>;
    } catch {
      return {};
    }
  }
}
