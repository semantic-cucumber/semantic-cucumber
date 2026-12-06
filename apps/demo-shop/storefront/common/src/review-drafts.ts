/** A review started and not posted: its comment, kept by the browser for the product. */
export interface ReviewDraft {
  readonly sku: string;
  readonly comment: string;
}

/** Where the drafts are kept, the browser's database in the shop. */
export interface DraftShelf {
  get(sku: string): Promise<ReviewDraft | undefined>;
  put(draft: ReviewDraft): Promise<void>;
  delete(sku: string): Promise<void>;
}

/** A customer who leaves a half-written review finds it again: until it is posted, or erased. */
export class ReviewDrafts {
  constructor(private readonly shelf: DraftShelf) {}

  async commentFor(sku: string): Promise<string> {
    return (await this.shelf.get(sku))?.comment ?? '';
  }

  keep(sku: string, comment: string): Promise<void> {
    return comment.trim() === '' ? this.shelf.delete(sku) : this.shelf.put({ sku, comment });
  }

  discard(sku: string): Promise<void> {
    return this.shelf.delete(sku);
  }
}

const DATABASE = 'demo-shop';
const VERSION = 1;
const STORE = 'review-drafts';

/** The drafts in the browser's IndexedDB, the database opened and closed at each use. */
export function reviewDraftsInTheBrowser(): ReviewDrafts {
  return new ReviewDrafts({
    get: (sku) => inStore('readonly', (store) => store.get(sku)) as Promise<ReviewDraft | undefined>,
    put: async (draft) => void (await inStore('readwrite', (store) => store.put(draft))),
    delete: async (sku) => void (await inStore('readwrite', (store) => store.delete(sku))),
  });
}

async function inStore(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest): Promise<unknown> {
  const database = await openDatabase();
  try {
    return await settled(use(database.transaction(STORE, mode).objectStore(STORE)));
  } finally {
    database.close();
  }
}

function openDatabase(): Promise<IDBDatabase> {
  const opening = indexedDB.open(DATABASE, VERSION);
  opening.onupgradeneeded = () => {
    if (!opening.result.objectStoreNames.contains(STORE)) opening.result.createObjectStore(STORE, { keyPath: 'sku' });
  };
  return settled(opening);
}

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
