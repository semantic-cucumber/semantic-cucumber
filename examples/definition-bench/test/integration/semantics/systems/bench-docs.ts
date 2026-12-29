import { collection, Systems } from '@semantic-cucumber/system';

export type ShelvedDocument = { id: string; name: string };
export type NoteDocument = { entry: string };

class BenchDocs extends Systems.DocumentDatabase.with({
  name: 'db:bench-docs',
  database: 'documents',
  collections: {
    shelved: collection<ShelvedDocument>('shelved', { key: 'id' }),
    // No key: its documents are only added or removed, never changed.
    notes: collection<NoteDocument>('notes'),
  },
}) {
  async reset(): Promise<void> {
    await this.driver.deleteAll('shelved');
    await this.driver.deleteAll('notes');
  }
}

export const benchDocs = BenchDocs.create();
