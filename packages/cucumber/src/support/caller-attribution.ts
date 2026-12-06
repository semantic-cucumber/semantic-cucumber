import { dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

type PrepareStackTrace = (error: Error, callSites: NodeJS.CallSite[]) => unknown;

/** Room for the library's own frames on top of the caller's, so the caller is never cut off. */
const MINIMUM_STACK_TRACE_LIMIT = 50;

/**
 * Runs `register` with the library's own frames hidden from any stack read meanwhile.
 *
 * Cucumber locates a step definition at the first stack frame outside its own code: without
 * this, every step would be reported as defined in our facade, not in the suite's file.
 * The previous formatter is delegated to, so source maps keep translating the caller's lines.
 */
export function attributedToCaller<Register extends (...args: never[]) => unknown>(
  register: Register,
  isLibraryFile: (fileName: string) => boolean = isFileOfThisLibrary,
): Register {
  return ((...args: never[]) => {
    const previousFormatter = Error.prepareStackTrace;
    const previousLimit = Error.stackTraceLimit;
    Error.prepareStackTrace = (error, callSites) =>
      formatStack(previousFormatter, error, callSites.filter((site) => !isLibraryFile(fileNameOf(site))));
    Error.stackTraceLimit = Math.max(previousLimit, MINIMUM_STACK_TRACE_LIMIT);
    try {
      return register(...args);
    } finally {
      Error.prepareStackTrace = previousFormatter;
      Error.stackTraceLimit = previousLimit;
    }
  }) as Register;
}

function formatStack(formatter: PrepareStackTrace | undefined, error: Error, callSites: NodeJS.CallSite[]): unknown {
  if (formatter !== undefined) return formatter(error, callSites);
  return [String(error), ...callSites.map((site) => `    at ${String(site)}`)].join('\n');
}

function fileNameOf(site: NodeJS.CallSite): string {
  const fileName = site.getFileName() ?? '';
  return fileName.startsWith('file://') ? fileURLToPath(fileName) : fileName;
}

// Every module of the package sits under this directory: `dist/` once built, `src/` from source.
export const libraryDirectory = directoryOfThisModule();

function isFileOfThisLibrary(fileName: string): boolean {
  return libraryDirectory !== undefined && fileName.startsWith(libraryDirectory + sep);
}

function directoryOfThisModule(): string | undefined {
  const previousFormatter = Error.prepareStackTrace;
  Error.prepareStackTrace = (_error, callSites) => callSites;
  try {
    const [ownSite] = new Error().stack as unknown as NodeJS.CallSite[];
    const fileName = ownSite === undefined ? '' : fileNameOf(ownSite);
    return fileName === '' ? undefined : dirname(fileName);
  } finally {
    Error.prepareStackTrace = previousFormatter;
  }
}
