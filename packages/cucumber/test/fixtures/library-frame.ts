/** Stands for the library's facade: a frame between the suite's call and Cucumber's registration. */
export function registerThroughLibrary<T>(register: () => T): T {
  return register();
}
