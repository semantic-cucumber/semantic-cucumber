/** Settles like `work`, or rejects once `milliseconds` have passed: an asset that never arrives must not hold the run. */
export function withinDeadline<Value>(work: Promise<Value>, milliseconds: number): Promise<Value> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${milliseconds} ms`)), milliseconds);
  });
  return Promise.race([work, expired]).finally(() => clearTimeout(timer));
}
