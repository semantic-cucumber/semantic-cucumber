export async function waitUntil(condition: () => boolean | Promise<boolean>, description: string, timeoutMilliseconds = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMilliseconds;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error(`Timed out after ${timeoutMilliseconds} ms waiting until ${description}.`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/** Checks the condition again and again for the whole duration: what happens asynchronously may happen late. */
export async function holdsThroughout(condition: () => Promise<void>, durationMilliseconds = 3_000, intervalMilliseconds = 500): Promise<void> {
  const deadline = Date.now() + durationMilliseconds;
  do {
    await condition();
    await new Promise((resolve) => setTimeout(resolve, intervalMilliseconds));
  } while (Date.now() < deadline);
  await condition();
}
