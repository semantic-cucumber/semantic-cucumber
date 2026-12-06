/** The line a probed process writes on exit: every file of the library it loaded. */
export const LOADED_MARK = 'COMPAT_LOADED ';

/**
 * Appended to a built file of an installed copy: notes the file in a set shared by every copy, printed once on
 * exit. ES5 and self-contained, for it runs in the ESM and the CommonJS build alike.
 */
export function probeSnippet(file: string): string {
  return `
;(function compatProbe(){var key=Symbol.for('semantic-cucumber.compat.loaded');var shared=globalThis;if(!shared[key]){shared[key]=new Set();process.on('exit',function(){process.stderr.write(${JSON.stringify(LOADED_MARK)}+JSON.stringify(Array.from(shared[key]))+'\\n');});}shared[key].add(${JSON.stringify(file)});})();
`;
}

/** The library files a process loaded, as its probe listed them; several processes add up. */
export function loadedFiles(output: string): string[] {
  const files = new Set<string>();
  for (const line of output.split('\n')) {
    const start = line.indexOf(LOADED_MARK);
    if (start === -1) continue;
    for (const file of JSON.parse(line.slice(start + LOADED_MARK.length)) as string[]) files.add(file);
  }
  return [...files];
}

/** The installed copy a built file belongs to: the folder that holds its `dist`. */
export function copyOf(file: string): string {
  const dist = file.lastIndexOf('/dist/');
  return dist === -1 ? file : file.slice(0, dist);
}

/** The distinct installed copies of a package among the files loaded. */
export function copiesOf(packageName: string, files: readonly string[]): string[] {
  return [...new Set(files.filter((file) => copyOf(file).endsWith(`/${packageName}`)).map(copyOf))];
}
