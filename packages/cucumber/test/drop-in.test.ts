import { describe, expect, it } from 'vitest';

/**
 * "Change your import, nothing else moves", checked mechanically. This test breaks on purpose the day Cucumber adds
 * an export we do not follow.
 */
describe('drop-in replacement of @cucumber/cucumber', () => {
  it('re-exports the whole public surface of Cucumber', async () => {
    const cucumber = await import('@cucumber/cucumber');
    const ours = await import('../src/index');

    const missing = Object.keys(cucumber).filter((name) => !(name in ours));

    expect(missing).toEqual([]);
  });

  it('replaces Given, When and Then, and leaves the rest identical', async () => {
    const cucumber = await import('@cucumber/cucumber');
    const ours = (await import('../src/index')) as unknown as Record<string, unknown>;
    const replaced = ['Given', 'When', 'Then'];

    const different = Object.keys(cucumber).filter(
      (name) => ours[name] !== (cucumber as unknown as Record<string, unknown>)[name],
    );

    expect(different.sort()).toEqual(replaced.sort());
  });

  // Registering a real step cannot be checked here: Cucumber refuses any registration outside a running execution.
  // The fixture project in `test/fixtures/cucumber-project`, run by the real binary, covers it.
});
