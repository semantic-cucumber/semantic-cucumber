import fs from 'node:fs';
import path from 'node:path';

/**
 * When this machine last published to, or fetched from, each repository, kept beside its store: the page
 * says it under the application's title. Only this machine's — another's are in the repository's own history.
 */
export class HubLog {
  private readonly file: string;

  private constructor(storeRoot: string, what: 'published' | 'fetched') {
    this.file = path.join(storeRoot, `${what}.json`);
  }

  static publications(storeRoot: string): HubLog {
    return new HubLog(storeRoot, 'published');
  }

  static fetches(storeRoot: string): HubLog {
    return new HubLog(storeRoot, 'fetched');
  }

  lastAt(url: string): Date | undefined {
    const at = this.read()[url];
    return at === undefined ? undefined : new Date(at);
  }

  record(url: string, at: Date): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, `${JSON.stringify({ ...this.read(), [url]: at.toISOString() }, null, 2)}\n`);
  }

  private read(): Record<string, string> {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8')) as Record<string, string>;
    } catch {
      return {};
    }
  }
}
