import fs from 'node:fs';

/** A reading of a file made again only once the file changed; none of a file that is not there. */
export function versionedReading<Reading, Rest extends readonly unknown[]>(read: (file: string, ...rest: Rest) => Reading): (file: string, ...rest: Rest) => Reading | undefined {
  const known = new Map<string, { readonly version: string; readonly reading: Reading }>();
  return (file, ...rest) => {
    const version = versionOf(file);
    if (version === undefined) return undefined;
    const last = known.get(file);
    if (last?.version === version) return last.reading;
    const reading = read(file, ...rest);
    known.set(file, { version, reading });
    return reading;
  };
}

function versionOf(file: string): string | undefined {
  try {
    const stat = fs.statSync(file);
    return `${stat.ino}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  } catch {
    return undefined;
  }
}
