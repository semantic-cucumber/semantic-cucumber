/**
 * What the public repository holds, as git pathspecs. Its history starts afresh, so it is built from this list of
 * what goes out rather than from a list of what stays: a file added elsewhere stays private until it is named here.
 */
export const PUBLISHED_PATHS = [
  'packages',
  'apps/demo-shop',
  'examples',
  'tools',
  ':(exclude)tools/roadmap',
  ':(exclude)tools/docs',
  ':(exclude)tools/comment-pass',
  ':(exclude)tools/word-guard',
  '.github',
  '.gitignore',
  'LICENSE',
  'README.md',
  'package.json',
  'package-lock.json',
  'tsconfig.base.json',
  'vitest.config.ts',
] as const;
