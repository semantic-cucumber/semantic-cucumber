import { bootstrapDrivers, startRecordingCalls } from '@semantic-cucumber/system/internal';
import { registerDeclaredPages } from '../front/pages';

/**
 * The drivers load their starting state before the browser opens: a front on a real mock server reads its mocks as it
 * first loads. The calls are recorded once the browser is open: a page that does not exist yet has nothing to intercept.
 * To be called before the systems are watched: an observer of the page set after the act would miss the toast it made
 * appear.
 */
export async function openTheDrivers(): Promise<void> {
  await bootstrapDrivers();
  await registerDeclaredPages();
  await startRecordingCalls();
}
