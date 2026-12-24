import { afterEach, describe, expect, it, vi } from 'vitest';
import { interop, loadOptional } from '../../src/drivers/interop';
import { isMissing, unloadable } from '../../src/drivers/interop';

interface Module {
  Producer: () => void;
  KafkaJS: object;
}

describe('interop', () => {
  it('returns the module when everything is on the surface', () => {
    const producer = () => undefined;

    expect(interop<Module>({ Producer: producer, KafkaJS: {} }).Producer).toBe(producer);
  });

  it('lifts what was only under default', () => {
    const producer = () => undefined;

    expect(interop<Module>({ default: { Producer: producer } }).Producer).toBe(producer);
  });

  // The real case: Node's CommonJS lexer detects KafkaJS on the surface and leaves Producer under default. Picking
  // one silently loses the other.
  it('merges both halves when they do not match', () => {
    const producer = () => undefined;
    const kafkaJS = {};

    const module = interop<Module>({ KafkaJS: kafkaJS, default: { Producer: producer, KafkaJS: kafkaJS } });

    expect(module.Producer).toBe(producer);
    expect(module.KafkaJS).toBe(kafkaJS);
  });

  it('lets the surface win over default', () => {
    const surface = () => undefined;

    expect(interop<Module>({ Producer: surface, default: { Producer: () => undefined } }).Producer).toBe(
      surface,
    );
  });

  it('leaves no default key in the merged module', () => {
    expect(interop<Module>({ default: { Producer: () => undefined } })).not.toHaveProperty('default');
  });
});

describe('loadOptional', () => {
  // The message replaces a "Cannot find module" thrown while loading support code, far from what asked for it.
  it('explains the missing client rather than propagating the error', async () => {
    await expect(
      loadOptional('un-client-qui-n-existe-pas', 'peuImporte' as never, 'npm i -D quelque-chose'),
    ).rejects.toThrowError(/is not installed.*npm i -D quelque-chose/s);
  });

  // A loaded but unusable module is reported here, not three calls later.
  it('refuses a module that does not expose what is expected', async () => {
    await expect(
      loadOptional('node:path', 'uneAPIQuiNExistePas' as never, 'npm i -D quelque-chose'),
    ).rejects.toThrowError(/is installed but does not expose/);
  });
});

describe('a client loaded at a version the library knows to break', () => {
  it('is refused before it is imported, the floor said', async () => {
    await expect(loadOptional('vitest', 'describe' as never, 'npm i -D vitest', { vitest: '>=999.0.0' })).rejects.toThrowError(
      /^vitest .* is installed; semantic-cucumber needs 999\.0\.0 or later/,
    );
  });

  it('is loaded at the floor or above', async () => {
    await expect(loadOptional('vitest', 'describe' as never, 'npm i -D vitest', { vitest: '>=0.0.1' })).resolves.toBeDefined();
  });
});

describe('a client of a major newer than the matrix played', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is loaded, with a warning written once however many systems load it', async () => {
    const written = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await expect(loadOptional('vitest', 'describe' as never, 'npm i -D vitest', {}, { vitest: '1' })).resolves.toBeDefined();
    await loadOptional('vitest', 'describe' as never, 'npm i -D vitest', {}, { vitest: '1' });

    const warnings = written.mock.calls.map(([text]) => String(text)).filter((text) => text.includes('tested up to'));
    expect(warnings).toEqual([expect.stringMatching(/^vitest \d+\.\S+ is installed; semantic-cucumber is tested up to vitest 1\.x\./)]);
  });
});

describe('a client that cannot be imported', () => {
  it('is said absent only when the package itself is not found', () => {
    expect(isMissing(Object.assign(new Error("Cannot find package 'pg' imported from /work/x.js"), { code: 'ERR_MODULE_NOT_FOUND' }), 'pg')).toBe(true);
    expect(isMissing(Object.assign(new Error("Cannot find module 'pg'"), { code: 'MODULE_NOT_FOUND' }), 'pg')).toBe(true);
  });

  it('is not said absent when it is there but needs something that is not', () => {
    const binding = Object.assign(new Error("Cannot find module '/work/node_modules/@confluentinc/kafka-javascript/build/Release/confluent-kafka-javascript.node'"), {
      code: 'MODULE_NOT_FOUND',
    });

    expect(isMissing(binding, '@confluentinc/kafka-javascript')).toBe(false);
  });

  it('names its cause, and a native binary built for another Node as such', () => {
    const abi = Object.assign(new Error('The module was compiled against a different Node.js version using NODE_MODULE_VERSION 127.'), { code: 'ERR_DLOPEN_FAILED' });
    const message = unloadable('@confluentinc/kafka-javascript', abi).message;

    expect(message).toMatch(/^"@confluentinc\/kafka-javascript" is installed but could not be loaded: The module was compiled against/);
    expect(message).toContain(`reinstall it under this Node (${process.version})`);
    expect(message).toContain('needs a C++ toolchain');
  });

  it('gives no native hint for a failure that is not one', () => {
    expect(unloadable('pg', new Error('Unexpected token')).message).toBe('"pg" is installed but could not be loaded: Unexpected token.');
  });
});
