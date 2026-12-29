import type { Locator } from '@playwright/test';
import { CONCEALED_VALUE, FILLS_PASSWORD_SOURCE } from '@semantic-cucumber/replay/internal';

const fillsPassword = new Function(`return (${FILLS_PASSWORD_SOURCE})`)() as (element: Element) => boolean;

// Short: the fill has already waited for its target, and a field still missing is concealed all the same.
const TYPE_READING_TIMEOUT = 500;

/** Fills the target; a failure is rethrown with the text concealed when it was typed into a password field. */
export async function fillConcealingPasswords(target: Locator, text: string): Promise<void> {
  await target.fill(text).catch(async (error: unknown) => {
    throw await concealingTheTypedText(error, text, () => target.evaluate(fillsPassword, undefined, { timeout: TYPE_READING_TIMEOUT }));
  });
}

/**
 * The error of a failed fill, its text concealed when it was typed into a password field: Playwright's call log quotes
 * it (`fill("…")`), and the step's error reaches the report as written. A field whose type cannot be read any more
 * (gone, or never found) may have been one, and is concealed as well.
 */
export async function concealingTheTypedText(error: unknown, text: string, fillsPasswordField: () => Promise<boolean>): Promise<unknown> {
  if (!(error instanceof Error) || text === '') return error;
  const password = await fillsPasswordField().catch(() => true);
  if (!password) return error;
  error.message = error.message.split(text).join(CONCEALED_VALUE);
  if (error.stack !== undefined) error.stack = error.stack.split(text).join(CONCEALED_VALUE);
  return error;
}
