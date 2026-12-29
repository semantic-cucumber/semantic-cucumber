import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, expectTypeOf, it } from 'vitest';
import { BrowserApiDriver, type BrowserNetwork, type InterceptedRequest, type InterceptedResponse } from '../../src/browser/browser-api.driver';
import { forgetCaches } from '../../src/http/caches';
import { Operation } from '../../src/http/operations/operation';
import { ExternalApiSystem } from '../../src/http/operations/operation-composite';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { assertAwaitedWritesStubbed, forgetStubbedQueries } from '../../src/http/stubbed-queries';

interface Album {
  readonly id: number;
  readonly photos: readonly string[];
}

const albumById = Operation.query({ description: 'Read an album', match: { method: 'GET', path: '/api/albums/:id' } });
const removePhotos = Operation.command({ description: 'Take photos out of an album', match: { method: 'POST', path: '/api/albums/:id/remove' } });

function library() {
  let handler: ((request: InterceptedRequest) => InterceptedResponse | null) | undefined;
  const network: BrowserNetwork = {
    async route(handle) {
      handler = handle;
    },
    routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }),
  };
  useDrivers({ http: BrowserApiDriver.of(network) });
  const api = ExternalApiSystem.create({ name: 'albums', operations: { albumById, removePhotos } });
  const send = (method: string, path: string, body?: unknown): InterceptedResponse | null =>
    handler!({ method, url: `http://localhost:4200${path}`, headers: { 'content-type': 'application/json' }, body: body === undefined ? '' : JSON.stringify(body) });
  const read = (id: number): unknown => JSON.parse(String(send('GET', `/api/albums/${id}`)?.body));
  return { api, send, read };
}

const takingOutWhatItIsSent = (album: Album, removal: { body: unknown }): Album => ({
  ...album,
  photos: album.photos.filter((photo) => !(removal.body as { photos: string[] }).photos.includes(photo)),
});

afterEach(() => {
  forgetCaches();
  forgetDrivers();
  forgetStubbedQueries();
});

describe('a read that follows a write', () => {
  it('serves its first answer until the write is accepted, then what the rule makes of the write', async () => {
    const { api, send, read } = library();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { id: 7, photos: ['plage.jpg', 'phare.jpg'] });
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).succeedsWith(200, takingOutWhatItIsSent);

    expect(read(7)).toEqual({ id: 7, photos: ['plage.jpg', 'phare.jpg'] });
    send('POST', '/api/albums/7/remove', { photos: ['phare.jpg'] });

    expect(read(7)).toEqual({ id: 7, photos: ['plage.jpg'] });
  });

  it('composes two writes, each from what the one before left', async () => {
    const { api, send, read } = library();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { id: 7, photos: ['plage.jpg', 'phare.jpg', 'chateau.jpg'] });
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).succeedsWith(200, takingOutWhatItIsSent);

    send('POST', '/api/albums/7/remove', { photos: ['phare.jpg'] });
    send('POST', '/api/albums/7/remove', { photos: ['plage.jpg'] });

    expect(read(7)).toEqual({ id: 7, photos: ['chateau.jpg'] });
  });

  // The Given that says what the API does names no album: the When alone does.
  it('builds, without a where of its own, on the answer the read serves for the resource asked', async () => {
    const { api, send, read } = library();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { id: 7, photos: ['plage.jpg', 'phare.jpg'] });
    await api.albumById.whenParams({ id: '8' }).succeedsWith(200, { id: 8, photos: ['chateau.jpg', 'phare.jpg'] });
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos).succeedsWith(200, takingOutWhatItIsSent);

    send('POST', '/api/albums/7/remove', { photos: ['phare.jpg'] });

    expect(read(7)).toEqual({ id: 7, photos: ['plage.jpg'] });
    expect(read(8)).toEqual({ id: 8, photos: ['chateau.jpg'] });
  });

  // An order list grows by what the shop answered to the order, its number included: the write's response.
  it('hands the rule the response the write was served', async () => {
    const { api, send, read } = library();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { id: 7, photos: [] });
    await api.removePhotos.succeedsWith(200, { removed: 'phare.jpg' });
    await api.albumById.after(api.removePhotos).succeedsWith(200, (album, removal) => ({ ...(album as Album), lastRemoved: (removal.responseBody as { removed: string }).removed }));

    send('POST', '/api/albums/7/remove', { photos: ['phare.jpg'] });

    expect(read(7)).toEqual({ id: 7, photos: [], lastRemoved: 'phare.jpg' });
  });

  it('changes nothing for a write the API refused', async () => {
    const { api, send, read } = library();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { id: 7, photos: ['plage.jpg', 'phare.jpg'] });
    await api.removePhotos.failsWith(500);
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).succeedsWith(200, takingOutWhatItIsSent);

    send('POST', '/api/albums/7/remove', { photos: ['phare.jpg'] });

    expect(read(7)).toEqual({ id: 7, photos: ['plage.jpg', 'phare.jpg'] });
  });

  it('waits for the write its where names, not one on another resource', async () => {
    const { api, send, read } = library();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { id: 7, photos: ['plage.jpg', 'phare.jpg'] });
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos.whenParams({ id: '7' })).whenParams({ id: '7' }).succeedsWith(200, takingOutWhatItIsSent);

    send('POST', '/api/albums/8/remove', { photos: ['phare.jpg'] });

    expect(read(7)).toEqual({ id: 7, photos: ['plage.jpg', 'phare.jpg'] });
  });

  it('serves a fixed answer once the write is accepted, when given one', async () => {
    const { api, send, read } = library();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { id: 7, photos: ['plage.jpg', 'phare.jpg'] });
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).succeedsWith(200, { id: 7, photos: ['plage.jpg'] });

    send('POST', '/api/albums/7/remove', { photos: ['phare.jpg'] });

    expect(read(7)).toEqual({ id: 7, photos: ['plage.jpg'] });
  });

  it('forgets the writes seen between two scenarios', async () => {
    const { api, send, read } = library();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { id: 7, photos: ['plage.jpg', 'phare.jpg'] });
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).succeedsWith(200, takingOutWhatItIsSent);
    send('POST', '/api/albums/7/remove', { photos: ['phare.jpg'] });

    await forgetCaches();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { id: 7, photos: ['plage.jpg', 'phare.jpg'] });

    expect(read(7)).toEqual({ id: 7, photos: ['plage.jpg', 'phare.jpg'] });
  });

  it('touches the answer it served before, as merges does on the read', async () => {
    const { api, send, read } = library();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { id: 7, title: 'Été', photos: ['plage.jpg'] });
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).merges(200, { title: 'Été 2026' });

    send('POST', '/api/albums/7/remove', { photos: [] });

    expect(read(7)).toEqual({ id: 7, title: 'Été 2026', photos: ['plage.jpg'] });
  });

  it('touches, without a where of its own, the answer the read serves for the resource asked', async () => {
    const { api, send, read } = library();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { id: 7, title: 'Été', photos: ['plage.jpg'] });
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos).merges(200, { title: 'Été 2026' });

    send('POST', '/api/albums/7/remove', { photos: [] });

    expect(read(7)).toEqual({ id: 7, title: 'Été 2026', photos: ['plage.jpg'] });
  });

  it('serves a file once the write is accepted', async () => {
    const { api, send } = library();
    const file = join(mkdtempSync(join(tmpdir(), 'after-write-')), 'cover.png');
    writeFileSync(file, Uint8Array.from([1, 2, 3]));
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).succeedsWithFile(200, file);

    send('POST', '/api/albums/7/remove', { photos: [] });

    expect(send('GET', '/api/albums/7')).toMatchObject({ status: 200, body: Uint8Array.from([1, 2, 3]), contentType: 'image/png' });
  });

  it('fails as the read fails, once the write is accepted: unavailable, unknown resource', async () => {
    const { api, send } = library();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { id: 7, photos: [] });
    await api.albumById.whenParams({ id: '8' }).succeedsWith(200, { id: 8, photos: [] });
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).unavailable();
    await api.albumById.after(api.removePhotos).whenParams({ id: '8' }).unknownResource();

    send('POST', '/api/albums/7/remove', { photos: [] });

    expect(send('GET', '/api/albums/7')?.status).toBe(503);
    expect(send('GET', '/api/albums/8')?.status).toBe(404);
  });

  it('follows a write for the read of a given body only, through whenBody', async () => {
    const { api, send } = library();
    await api.albumById.whenBody.matches({ view: 'full' }).succeedsWith(200, { id: 7, photos: ['plage.jpg', 'phare.jpg'] });
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos).whenBody.matches({ view: 'full' }).succeedsWith(200, takingOutWhatItIsSent);

    send('POST', '/api/albums/7/remove', { photos: ['phare.jpg'] });

    expect(JSON.parse(String(send('GET', '/api/albums/7', { view: 'full' })?.body))).toEqual({ id: 7, photos: ['plage.jpg'] });
    expect(send('GET', '/api/albums/7', { view: 'light' })).toBeNull();
  });

  // Served by nothing of the scenario, the write would never be seen accepted: the answer after would wait for nothing.
  it('refuses, at the act, an answer awaiting a write no stub of the scenario serves', async () => {
    const { api } = library();
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).succeedsWith(200, takingOutWhatItIsSent);

    expect(() => assertAwaitedWritesStubbed()).toThrow(/albums:albumById waits for albums:removePhotos, which no stub of the scenario serves/);
  });

  it('lets an answer await a write the scenario stubs, refused by the API or not', async () => {
    const { api } = library();
    await api.removePhotos.failsWith(500);
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).succeedsWith(200, takingOutWhatItIsSent);

    expect(() => assertAwaitedWritesStubbed()).not.toThrow();
  });

  // A read changes nothing the API holds: it cannot bring another answer in.
  it('takes only a write for what brings the answer in', () => {
    const { api } = library();

    expectTypeOf(api.albumById.after).parameter(0).not.toEqualTypeOf<typeof api.albumById>();
    expect(() => api.albumById.after(api.albumById as never)).toThrow(/albums:albumById is a read/);
  });
});
