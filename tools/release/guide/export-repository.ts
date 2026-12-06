/**
 * Builds the public copy of a repository (the extension, the site) in a folder of its own, from its last commit, without its history,
 * in a single commit tagged with the version:
 *   npx tsx tools/release/guide/export-repository.ts <source> <folder> "<message>" <tag> "<author name>" "<author email>" [excluded path…]
 */
import path from 'node:path';
import { exportAsOneCommit } from './single-commit';

const [source, target, message, tag, authorName, authorEmail, ...excluded] = process.argv.slice(2);
if (source === undefined || target === undefined || message === undefined || tag === undefined || authorName === undefined || authorEmail === undefined) {
  throw new Error('Usage: export-repository <source> <folder> "<message>" <tag> "<author name>" "<author email>" [excluded path…]');
}

const files = exportAsOneCommit({ source, target, excluded, message, tag, author: { name: authorName, email: authorEmail } });
console.log(`${files.length} files of ${path.resolve(source)} in ${path.resolve(target)}, one commit tagged ${tag}, by ${authorName} <${authorEmail}>.`);
