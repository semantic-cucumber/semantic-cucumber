export async function waitUntil(condition: () => boolean | Promise<boolean>, description: string, timeoutMilliseconds = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMilliseconds;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error(`Timed out after ${timeoutMilliseconds} ms waiting until ${description}.`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
