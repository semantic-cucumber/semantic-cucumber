import type { KeptNow } from '../core/delta';

/**
 * A state the browser keeps under one name, a key of a storage or a store of a database: read as it stands by a
 * `.holdsIn`, compared with its mark by a `.changedIn`, which says nothing changed (`undefined`) or what it keeps now.
 */
export interface KeptByTheBrowser<Value> {
  readonly keptByTheBrowser: true;
  read(): Promise<Value>;
  mark(): Promise<string>;
  since(mark: string): Promise<KeptNow<Value> | undefined>;
  fingerprint(): Promise<string>;
}
