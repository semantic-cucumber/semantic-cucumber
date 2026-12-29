import type { MessageKey, Translate } from '../../../i18n';
import { describeUnknownKeys } from './configuration-problems';
import { unknownConfigurationKeys } from '../run-config';

// On globalThis, not in a module variable: the command, the steps and the formatter each load a bundle of their own.
const SAID = Symbol.for('semantic-cucumber.configuration-notice');

type Holder = Record<symbol, boolean | undefined>;

/** The keys `semantic-cucumber.json` holds that nothing reads, said once by process, whoever reads the file first. */
export function sayUnknownConfigurationKeysOnce(cwd: string, translate: () => Translate<MessageKey>, say: (text: string) => void): void {
  if ((globalThis as unknown as Holder)[SAID] === true) return;
  leaveUnknownConfigurationKeysUnsaid();
  const keys = unknownConfigurationKeys(cwd);
  if (keys.length > 0) say(describeUnknownKeys(keys, translate()));
}

/** What started this process says them already. */
export function leaveUnknownConfigurationKeysUnsaid(): void {
  (globalThis as unknown as Holder)[SAID] = true;
}

/** Between two commands of one process, the tests: the next one says them again. */
export function forgetUnknownConfigurationKeysSaid(): void {
  delete (globalThis as unknown as Holder)[SAID];
}
