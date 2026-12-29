import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');

/** The declaration files a published package ships, joined: what a project compiles against once it installs it. */
export function publishedDeclarationsOf(name: string): string {
  const dist = path.join(root, 'packages', name, 'dist');
  if (!fs.existsSync(dist)) throw new Error(`${name}/dist absent: build the package first.`);
  return fs
    .readdirSync(dist, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.d\.c?ts$/.test(file))
    .map((file) => fs.readFileSync(path.join(dist, file), 'utf8'))
    .join('\n');
}
