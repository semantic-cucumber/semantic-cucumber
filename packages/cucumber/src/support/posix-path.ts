import path from 'node:path';

/**
 * A relative path with `/`, as the model, the run trace and the editor compare them: a model written on
 * Windows then matches one written on macOS, and nothing that reads it has to guess the separator.
 */
export function posixPath(file: string, separator: string = path.sep): string {
  return separator === '/' ? file : file.split(separator).join('/');
}
