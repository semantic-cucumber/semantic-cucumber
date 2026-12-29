import { withoutCredentials } from '../../support/text/without-credentials';
import fs from 'node:fs';
import path from 'node:path';
import { writingInStore } from '../history/store-format';
import { replaceFile } from '../../support/files/replaced-file';

/** What this machine knows of a repository from its own exchanges with it. */
export interface Remembered {
  /** The commit the repository stood on after this machine last published or fetched: another one is news. */
  readonly head?: string;
  /** The build of the library that rendered the pages this machine last published: another one renders them anew. */
  readonly build?: string;
  /** Whether it publishes the report's pages. */
  readonly pages?: boolean;
}

/** What this machine remembers of each repository, kept beside its store. */
export class HubMemory {
  private readonly file: string;

  constructor(storeRoot: string) {
    this.file = path.join(storeRoot, 'known-heads.json');
  }

  of(url: string): Remembered {
    const kept = this.read()[withoutCredentials(url)];
    // Written by the version before the build was kept: a commit alone.
    return typeof kept === 'string' ? { head: kept } : (kept ?? {});
  }

  remember(url: string, learnt: Remembered): void {
    writingInStore(path.dirname(this.file), path.dirname(this.file), () => replaceFile(this.file, `${JSON.stringify({ ...this.read(), [withoutCredentials(url)]: { ...this.of(url), ...learnt } }, null, 2)}\n`));
  }

  private read(): Record<string, Remembered | string> {
    try {
      const kept = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Record<string, Remembered | string>;
      // An earlier version kept them under the address as it was reached, credentials included.
      return Object.fromEntries(Object.entries(kept).map(([url, learnt]) => [withoutCredentials(url), learnt]));
    } catch {
      return {};
    }
  }
}
