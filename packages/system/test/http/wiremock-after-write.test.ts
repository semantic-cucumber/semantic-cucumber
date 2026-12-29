import { afterEach, describe, expect, it } from 'vitest';
import type { WiremockAdminClient } from '../../src/http/wiremock-admin-client';
import { WiremockDriver } from '../../src/http/wiremock.driver';
import { Operation } from '../../src/http/operations/operation';
import { ExternalApiSystem } from '../../src/http/operations/operation-composite';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { forgetStubbedQueries } from '../../src/http/stubbed-queries';
import { EXPECTED_RULE } from '../../src/core/expected-rule';

const albumById = Operation.query({ description: 'Read an album', match: { method: 'GET', path: '/api/albums/:id' } });
const removePhotos = Operation.command({ description: 'Take photos out of an album', match: { method: 'POST', path: '/api/albums/:id/remove' } });

interface Mapping {
  readonly name: string;
  readonly scenarioName?: string;
  readonly requiredScenarioState?: string;
  readonly newScenarioState?: string;
  readonly response: { readonly status: number; readonly jsonBody?: unknown };
}

function wiremock() {
  const byId = new Map<string, Mapping>();
  const posted: string[] = [];
  const client: WiremockAdminClient = {
    async getJson<T>(): Promise<T> {
      return { requests: [], mappings: [] } as T;
    },
    async postJson<T>(path: string, body: unknown): Promise<T> {
      posted.push(path);
      if (path !== '/__admin/mappings') return undefined as T;
      const id = `id-${byId.size + 1}`;
      byId.set(id, body as Mapping);
      return { id } as T;
    },
    async putJson<T>(path: string, body: unknown): Promise<T> {
      byId.set(path.replace('/__admin/mappings/', ''), body as Mapping);
      return undefined as T;
    },
    async deleteJson<T>(path: string): Promise<T> {
      byId.delete(path.replace('/__admin/mappings/', ''));
      return undefined as T;
    },
    async putText(): Promise<void> {},
  };
  const driver = WiremockDriver.of(client);
  useDrivers({ http: driver });
  const api = ExternalApiSystem.create({ name: 'albums', operations: { albumById, removePhotos } });
  const mapping = (name: string): Mapping | undefined => [...byId.values()].find((placed) => placed.name === name);
  return { api, driver, mapping, posted };
}

afterEach(() => {
  forgetDrivers();
  forgetStubbedQueries();
});

describe('a read that follows a write, under WireMock', () => {
  // WireMock's states: the accepted write moves the state, the answer after waits for it, the first one gives way.
  it('serves the fixed answer in the state an accepted write moves to, the first answer before it', async () => {
    const { api, mapping } = wiremock();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { photos: ['plage.jpg', 'phare.jpg'] });
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).succeedsWith(200, { photos: ['plage.jpg'] });

    const after = mapping('albums:albumById-scenario-id=7:after:albums:removePhotos-scenario');
    expect(after).toMatchObject({ requiredScenarioState: 'after', response: { jsonBody: { photos: ['plage.jpg'] } } });
    expect(mapping('albums:removePhotos-scenario')).toMatchObject({ scenarioName: after?.scenarioName, newScenarioState: 'after' });
    expect(mapping('albums:albumById-scenario-id=7')).toMatchObject({ scenarioName: after?.scenarioName, requiredScenarioState: 'Started' });
  });

  it('moves the state whatever order the Given placed the write and the answer after in', async () => {
    const { api, mapping } = wiremock();
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).succeedsWith(200, { photos: ['plage.jpg'] });
    await api.removePhotos.succeedsWith(200);

    expect(mapping('albums:removePhotos-scenario')).toMatchObject({ newScenarioState: 'after' });
  });

  it('leaves a refused write without moving the state', async () => {
    const { api, mapping } = wiremock();
    await api.removePhotos.failsWith(500);
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).succeedsWith(200, { photos: ['plage.jpg'] });

    expect(mapping('albums:removePhotos-scenario')?.newScenarioState).toBeUndefined();
  });

  it('refuses a rule, which its server cannot compute from a write it received', async () => {
    const { api } = wiremock();

    await expect(api.albumById.after(api.removePhotos).succeedsWith(200, (album) => album)).rejects.toThrow(/WireMock.*fixed answer/);
  });

  it('serves merges as a fixed answer, computed from the one served before the write', async () => {
    const { api, mapping } = wiremock();
    await api.albumById.whenParams({ id: '7' }).succeedsWith(200, { title: 'Été', photos: ['plage.jpg'] });
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).merges(200, { title: 'Été 2026' });

    expect(mapping('albums:albumById-scenario-id=7:after:albums:removePhotos-scenario')).toMatchObject({
      requiredScenarioState: 'after',
      response: { jsonBody: { title: 'Été 2026', photos: ['plage.jpg'] } },
    });
  });

  it('takes over from the mock whenBody placed, for a read of that body', async () => {
    const { api, mapping } = wiremock();
    await api.albumById.whenBody.matches({ view: 'full' }).succeedsWith(200, { photos: ['plage.jpg', 'phare.jpg'] });
    await api.removePhotos.succeedsWith(200);
    await api.albumById.after(api.removePhotos).whenBody.matches({ view: 'full' }).succeedsWith(200, { photos: ['plage.jpg'] });

    expect(mapping('albums:albumById:body:{"matches":[{"view":"full"}]}')).toMatchObject({ requiredScenarioState: 'Started' });
  });

  it('refuses, for a read that follows a write, a body filtered on a rule a Then expects', () => {
    const { api } = wiremock();
    const takenAt = { [EXPECTED_RULE]: { written: 'just now', nature: 'an instant of the scenario', mockLimit: 'never within a second', verifiedInThen: 'the date', carriesWrittenValues: false } };

    expect(() => api.albumById.after(api.removePhotos).whenBody.matches({ takenAt })).toThrow('The mock of albums:albumById filters its body on just now, an instant of the scenario.');
  });

  it('puts its states back at the start between two scenarios', async () => {
    const { api, driver, posted } = wiremock();
    await api.albumById.after(api.removePhotos).whenParams({ id: '7' }).succeedsWith(200, { photos: ['plage.jpg'] });

    await driver.resetPlaced();

    expect(posted).toContain('/__admin/scenarios/reset');
  });
});
