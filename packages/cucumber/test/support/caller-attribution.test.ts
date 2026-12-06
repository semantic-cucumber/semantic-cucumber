import { afterEach, describe, expect, it } from 'vitest';
import { attributedToCaller } from '../../src/support/caller-attribution';
import { registerThroughLibrary } from '../fixtures/library-frame';

const isLibraryFile = (fileName: string) => fileName.endsWith('library-frame.ts');

/** Reads the stack as Cucumber does when it locates a definition. */
const readStack = () => new Error().stack ?? '';

describe('attributedToCaller', () => {
  const originalFormatter = Error.prepareStackTrace;
  const originalLimit = Error.stackTraceLimit;
  afterEach(() => {
    Error.prepareStackTrace = originalFormatter;
    Error.stackTraceLimit = originalLimit;
  });

  it('hides the library frames from the stack read during registration', () => {
    const register = attributedToCaller(readStack, isLibraryFile);

    const stack = registerThroughLibrary(register);

    expect(stack).not.toContain('library-frame.ts');
    expect(stack).toContain('caller-attribution.test.ts');
  });

  it('leaves the stack intact outside registration', () => {
    attributedToCaller(readStack, isLibraryFile)();

    expect(registerThroughLibrary(readStack)).toContain('library-frame.ts');
  });

  it('delegates to the formatter in place, so that source maps still translate the lines', () => {
    const formatted: string[][] = [];
    Error.prepareStackTrace = (_error, callSites) => {
      formatted.push(callSites.map((site) => site.getFileName() ?? ''));
      return 'formatted by the previous formatter';
    };

    const stack = registerThroughLibrary(attributedToCaller(readStack, isLibraryFile));

    expect(stack).toBe('formatted by the previous formatter');
    expect(formatted[0]?.some((fileName) => fileName.endsWith('library-frame.ts'))).toBe(false);
  });

  it('formats the stack the way V8 does when no formatter is in place', () => {
    (Error as { prepareStackTrace?: unknown }).prepareStackTrace = undefined;

    const stack = registerThroughLibrary(attributedToCaller(readStack, isLibraryFile));

    expect(stack.split('\n')[0]).toBe('Error');
    expect(stack).toMatch(/\n {4}at .*caller-attribution\.test\.ts:\d+:\d+/);
  });

  it('yields the caller’s place even under a short stack limit', () => {
    Error.stackTraceLimit = 1;

    const stack = registerThroughLibrary(attributedToCaller(readStack, isLibraryFile));

    expect(stack).toContain('caller-attribution.test.ts');
    expect(Error.stackTraceLimit).toBe(1);
  });

  it('restores the formatter even when registration throws', () => {
    const failing = attributedToCaller(() => {
      throw new Error('invalid definition');
    }, isLibraryFile);

    expect(() => failing()).toThrow('invalid definition');
    expect(Error.prepareStackTrace).toBe(originalFormatter);
  });

  it('passes the arguments on and returns the registration’s result', () => {
    const register = attributedToCaller((pattern: string, code: () => void) => `${pattern}:${typeof code}`);

    expect(register('an order exists', () => {})).toBe('an order exists:function');
  });
});
