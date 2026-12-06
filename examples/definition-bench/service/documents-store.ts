import { MongoClient, type Collection } from 'mongodb';

export type Shelved = { readonly id: string; readonly name: string };
type Note = { readonly entry: string };

/** The documents the service writes: `shelved` has a key, so a document can change; `notes` has none, its documents are only added. */
export class DocumentsStore {
  private readonly client: MongoClient;

  constructor(url: string) {
    this.client = new MongoClient(url);
  }

  async insert(document: Shelved): Promise<void> {
    await this.shelved().insertOne({ ...document });
  }

  async find(id: string): Promise<Shelved | undefined> {
    const found = await this.shelved().findOne({ id }, { projection: { _id: 0 } });
    return found ?? undefined;
  }

  async rename(document: Shelved): Promise<void> {
    await this.shelved().updateOne({ id: document.id }, { $set: { name: document.name } });
  }

  async delete(id: string): Promise<void> {
    await this.shelved().deleteOne({ id });
  }

  async note(entry: string): Promise<void> {
    await this.client.db().collection<Note>('notes').insertOne({ entry });
  }

  private shelved(): Collection<Shelved> {
    return this.client.db().collection<Shelved>('shelved');
  }
}
