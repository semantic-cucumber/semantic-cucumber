import { describe, expect, it } from 'vitest';
import { Systems } from '../../src/index';
import { httpDriver } from '../../src/drivers/driver-registry';

// A runner without type-checking (tsx) lets a view that skips `with` reach the run: it must say so there.
describe('a view that extends its family instead of Systems.<Family>.with', () => {
  const families = ['SqlDatabase', 'DocumentDatabase', 'Cache', 'MessageBus', 'PushChannel', 'Browser'] as const;

  it.each(families)('is refused at construction, with the declaration to write instead (%s)', (family) => {
    const Base = Systems[family] as unknown as abstract new () => object;
    class LiveChannel extends Base {}
    const Undeclared = LiveChannel as unknown as new () => object;

    expect(() => new Undeclared()).toThrow(
      `"LiveChannel" is not declared: write \`class LiveChannel extends Systems.${family}.with({ name, … })\`, ` +
        `or \`Systems.${family}.create({ name, … })\` for a view without behaviour.`,
    );
  });

  it.each(['ExternalAPI', 'Mailbox'] as const)('is refused at construction for an operations family too (%s)', (family) => {
    const Base = Systems[family] as unknown as abstract new (resolve: typeof httpDriver) => object;
    class Partner extends Base {}
    const Undeclared = Partner as unknown as new (resolve: typeof httpDriver) => object;

    expect(() => new Undeclared(httpDriver)).toThrow(`"Partner" is not declared: write \`class Partner extends Systems.${family}.with({ name, … })\``);
  });

  it('is accepted once declared through with, and its own subclass too', () => {
    class Outbox extends Systems.Cache.with({ name: 'cache:outbox', keys: {} }) {}
    class AuditedOutbox extends Outbox {}

    expect(new AuditedOutbox().name).toBe('cache:outbox');
  });
});
