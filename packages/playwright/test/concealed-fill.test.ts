import { describe, expect, it } from 'vitest';
import { concealingTheTypedText } from '../src/concealed-fill';

// As Playwright words a fill that fails: the call log quotes the text typed.
function failedFill(text: string): Error {
  const error = new Error(`locator.fill: Timeout 30000ms exceeded.\nCall log:\n  - waiting for getByLabel('Password')\n    - fill("${text}")\n`);
  error.stack = `${error.message}\n    at PlaywrightBrowserClient.fill (playwright-browser-client.ts:328:5)`;
  return error;
}

const isPassword = () => Promise.resolve(true);
const isNotPassword = () => Promise.resolve(false);
const typeUnknown = () => Promise.reject(new Error('locator.evaluate: Timeout 500ms exceeded.'));

describe('the error of a fill that failed', () => {
  it('quotes dots in place of the password typed, in its message and in its stack', async () => {
    const error = (await concealingTheTypedText(failedFill('S3cret!'), 'S3cret!', isPassword)) as Error;

    expect(error.message).toBe("locator.fill: Timeout 30000ms exceeded.\nCall log:\n  - waiting for getByLabel('Password')\n    - fill(\"••••••••\")\n");
    expect(error.stack).toBe(`${error.message}\n    at PlaywrightBrowserClient.fill (playwright-browser-client.ts:328:5)`);
  });

  it('keeps its kind, for what tells a timeout apart from another failure', async () => {
    class TimeoutError extends Error {}
    const timeout = Object.assign(new TimeoutError('fill("S3cret!")'), { stack: 'fill("S3cret!")' });

    const error = await concealingTheTypedText(timeout, 'S3cret!', isPassword);

    expect(error).toBe(timeout);
    expect(timeout.message).toBe('fill("••••••••")');
  });

  it('quotes dots too when the type of the field cannot be known any more', async () => {
    const error = (await concealingTheTypedText(failedFill('S3cret!'), 'S3cret!', typeUnknown)) as Error;

    expect(error.message).toContain('fill("••••••••")');
  });

  it('quotes the text typed in any other field, which tells what the step was doing', async () => {
    const error = (await concealingTheTypedText(failedFill('Lovely mug'), 'Lovely mug', isNotPassword)) as Error;

    expect(error.message).toContain('fill("Lovely mug")');
  });
});
