const DERIVATION = /\bstoreIdOf\b/;

export function filesDerivingAnIdDirectly(files: readonly { readonly path: string; readonly text: string }[], allowed: ReadonlySet<string>): string[] {
  return files.filter((file) => !allowed.has(file.path) && DERIVATION.test(file.text)).map((file) => file.path);
}
