import { CLIENT_CEILINGS, CLIENT_RANGES, clientNewerThanTested, clientTooOld, installedVersion, packageNameOf } from './client-versions';

/**
 * A CommonJS package loaded dynamically arrives in two pieces: the exports Node's lexer detected, on the surface, and
 * the whole `module.exports` under `default`. They differ (the Confluent client exposes `KafkaJS` on the surface and
 * leaves `Producer` under `default`), so picking one silently loses the other: only their union is reliable.
 */
export function interop<T>(module: unknown): T {
  const namespace = module as { default?: unknown };
  const fromDefault =
    typeof namespace.default === 'object' && namespace.default !== null ? namespace.default : {};

  const merged: Record<string, unknown> = { ...fromDefault, ...namespace };
  delete merged.default;

  return merged as T;
}

/**
 * The specifier is a variable on purpose: the module is not a dependency of the library, and a literal import would
 * require installing it to compile. `expected` names what the caller relies on, so an unusable module is reported
 * here and not three calls later.
 */
export async function loadOptional<T>(
  specifier: string,
  expected: keyof T,
  install: string,
  ranges: Readonly<Record<string, string>> = CLIENT_RANGES,
  ceilings: Readonly<Record<string, string>> = CLIENT_CEILINGS,
): Promise<T> {
  const packageName = packageNameOf(specifier);
  // Before loading: a client known to break may not fail when loaded, but hang at its first call (pg before 8.0.3).
  const installed = installedVersion(packageName);
  const tooOld = installed === undefined ? undefined : clientTooOld(packageName, installed, ranges[packageName]);
  if (tooOld !== undefined) throw new Error(tooOld);
  if (installed !== undefined) warnOnceIfNewerThanTested(packageName, installed, ceilings[packageName]);

  let loaded: unknown;
  try {
    loaded = await importModule(specifier);
  } catch (error) {
    // Absent when it cannot even be resolved, whatever form the loader gave its error.
    throw installed === undefined || isMissing(error, packageName) ? missing(specifier, install) : unloadable(specifier, error);
  }

  const module = interop<T>(loaded);
  if (module[expected] === undefined) throw unexpectedShape(specifier, String(expected));

  return module;
}

const importModule = (specifier: string): Promise<unknown> => import(specifier);

const warnedClients = new Set<string>();

// Once per client: each system of the suite loads it again, and the same sentence repeated would bury the run.
function warnOnceIfNewerThanTested(packageName: string, installed: string, testedMajor: string | undefined): void {
  const warning = clientNewerThanTested(packageName, installed, testedMajor);
  if (warning === undefined || warnedClients.has(packageName)) return;
  warnedClients.add(packageName);
  process.stderr.write(`${warning}\n`);
}

/** Whether the import failed for want of the package itself, not of something the installed package needs. */
export function isMissing(error: unknown, packageName: string): boolean {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (code !== 'ERR_MODULE_NOT_FOUND' && code !== 'MODULE_NOT_FOUND') return false;
  return typeof message === 'string' && (message.includes(`'${packageName}'`) || message.includes(`"${packageName}"`));
}

const NATIVE_FAILURE = /\.node\b|ERR_DLOPEN_FAILED|NODE_MODULE_VERSION/;

/**
 * A client installed but impossible to load: said so, with its cause, never as absent — reinstalling an absent
 * client would not repair it. A native binary built for another Node, or never built, is named as such.
 */
export function unloadable(specifier: string, error: unknown): Error {
  const cause = error instanceof Error ? error.message.split('\n')[0] ?? error.message : String(error);
  const native = NATIVE_FAILURE.test(`${cause} ${(error as { code?: unknown } | undefined)?.code ?? ''}`)
    ? ` Its native binary was built for another Node, or not built: reinstall it under this Node (${process.version}). ` +
      'Where its authors publish no binary for this Node, installing compiles it, which needs a C++ toolchain.'
    : '';
  return new Error(`"${specifier}" is installed but could not be loaded: ${cause}.${native}`, { cause: error });
}

function missing(specifier: string, install: string): Error {
  return new Error(
    `"${specifier}" is not installed. Observing this system requires the project's client: ${install}.`,
  );
}

function unexpectedShape(specifier: string, expected: string): Error {
  return new Error(
    `"${specifier}" is installed but does not expose "${expected}". ` +
      'Its version is not one the library knows how to drive.',
  );
}
