import { describe, expect, it, vi } from 'vitest';

const registered = vi.hoisted(() => ({ beforeAll: [] as unknown[][] }));

vi.mock('@cucumber/cucumber', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();
  const ignore = () => undefined;
  return {
    ...original,
    defineParameterType: ignore,
    Before: ignore,
    After: ignore,
    AfterAll: ignore,
    AfterStep: ignore,
    BeforeStep: ignore,
    BeforeAll: (...args: unknown[]) => {
      registered.beforeAll.push(args);
    },
  };
});

const { Actors, initSemantics } = await import('../src');
const { back, httpDriver, WiremockDriver } = await import('@semantic-cucumber/system');
const { forgetDrivers } = await import('@semantic-cucumber/system/internal');

class Member extends Actors.Human {}

describe('the drivers bootstrap hook', () => {
  it('gives the drivers more than Cucumber’s default 5 s to start', () => {
    initSemantics({ actors: { member: Member } });

    const [options] = registered.beforeAll.at(-1) ?? [];
    expect(options).toEqual({ timeout: expect.any(Number) });
    expect((options as { timeout: number }).timeout).toBeGreaterThan(60_000);
  });
});

describe('an infra built once its addresses exist', () => {
  type Hook = [{ timeout: number }, () => Promise<void>];
  const hooksOf = (play: () => void): Hook[] => {
    const before = registered.beforeAll.length;
    play();
    return registered.beforeAll.slice(before) as Hook[];
  };

  it('builds it in the first hook the library declares, before the drivers start, with time to pull images', async () => {
    forgetDrivers();
    const hooks = hooksOf(() => initSemantics({ actors: { member: Member }, infra: async () => back().withApi({ baseUrl: 'http://localhost:9191' }) }));

    expect(hooks).toHaveLength(2);
    expect(hooks[0]![0].timeout).toBeGreaterThan(hooks[1]![0].timeout);
    expect(() => httpDriver()).toThrow();
    await hooks[0]![1]();
    expect(httpDriver()).toBeInstanceOf(WiremockDriver);
    forgetDrivers();
  });

  it('names the infra when it cannot be built, rather than failing the first scenario far from the cause', async () => {
    const [build] = hooksOf(() =>
      initSemantics({
        actors: { member: Member },
        infra: async () => {
          throw new Error('Could not find a working container runtime strategy');
        },
      }),
    );

    await expect(build![1]()).rejects.toThrow('The infra given to initSemantics could not be built: Could not find a working container runtime strategy');
  });
});
