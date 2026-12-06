import { setWorldConstructor, World, type IWorldOptions } from '@cucumber/cucumber';

import { authorizationHeaderOf, type Actor } from './actors';
import type { ProductDocument, ReviewDocument } from './catalog-database';
import { environment } from './environment';
import { testInfrastructure } from './test-infrastructure';

export type CatalogResponse = { status: number; body: unknown };

type Documents = { products: ProductDocument[]; reviews: ReviewDocument[] };

export class CatalogWorld extends World {
  private readonly actors = new Map<string, Actor>();
  private lastResponse?: CatalogResponse;
  private documentsBefore?: Documents;

  constructor(options: IWorldOptions) {
    super(options);
  }

  introduce(name: string, kind: 'customer' | 'merchandiser'): void {
    this.actors.set(name, { kind, name });
  }

  actorNamed(name: string): Actor {
    if (name === 'visitor') return { kind: 'visitor' };
    const actor = this.actors.get(name);
    if (actor === undefined) throw new Error(`${name} was never introduced by the scenario.`);
    return actor;
  }

  // The documents are read just before the request: what the scenario's Given wrote is not an effect of the When.
  async requestAs(name: string, method: string, path: string, body?: unknown): Promise<void> {
    this.documentsBefore = await this.readDocuments();
    const response = await fetch(`${environment.catalogUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...authorizationHeaderOf(this.actorNamed(name)) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    this.lastResponse = { status: response.status, body: text === '' ? undefined : JSON.parse(text) };
  }

  response(): CatalogResponse {
    if (this.lastResponse === undefined) throw new Error('No request was sent to catalog.');
    return this.lastResponse;
  }

  documentsBeforeRequest(): Documents {
    if (this.documentsBefore === undefined) throw new Error('No request was sent to catalog.');
    return this.documentsBefore;
  }

  async readDocuments(): Promise<Documents> {
    const { database } = testInfrastructure();
    return { products: await database.readProducts(), reviews: await database.readReviews() };
  }
}

setWorldConstructor(CatalogWorld);
