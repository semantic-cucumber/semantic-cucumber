import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { stringLiterals } from './french-literals';

const ROOT = path.resolve(__dirname, '../..');

// Forms the library no longer has: a message or a page that still offers one sends its reader to an error.
const RETIRED_NAMES =
  /\.requestedIn\b|Then\.SideEffect\b|Then\.State\b|Then\.OperationRequested\b|toasts\.shown\b|Systems\.WebSocket\b|\bTasksPage\b|\bdefineActors\b|\bobserveEffects\(\)|Dom\.selector\b|Dom\.(?:testId|role|label|text|css)\(|\bmigrate-dom\b|Given\.State\b|Given\.ActorIs\b|Given\.ActorProperty\b|Then\.AccessDenied\b|Then\.BusinessRefusal\b|\bPages\.(?:page|layout|wholeScreen)\b|(?<![\w$.])Dom\.[a-zA-Z]|(?<![\w$.])By\.[a-z]/;

function trackedFiles(...pathspecs: string[]): string[] {
  return execFileSync('git', ['ls-files', '--', ...pathspecs], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((file) => file !== '' && fs.existsSync(path.join(ROOT, file)));
}

function offendingLiterals(file: string): string[] {
  return stringLiterals(fs.readFileSync(path.join(ROOT, file), 'utf8'))
    .filter((literal) => RETIRED_NAMES.test(literal.text))
    .map((literal) => `${file}:${literal.line}  ${literal.text.slice(0, 100)}`);
}

function offendingParagraphs(file: string): string[] {
  return fs
    .readFileSync(path.join(ROOT, file), 'utf8')
    .split(/\n\s*\n/)
    .filter((paragraph) => RETIRED_NAMES.test(paragraph))
    .map((paragraph) => `${file}  ${paragraph.trim().slice(0, 100)}`);
}

describe('what the library prints and publishes', () => {
  it('offers no retired name in its messages', () => {
    const sources = trackedFiles('packages/*/src/*.ts', 'packages/*/src/*.tsx').filter((file) => !file.endsWith('.d.ts'));
    expect(sources.flatMap(offendingLiterals)).toEqual([]);
  });

  it('offers no retired name in its published pages', () => {
    const pages = trackedFiles('packages/*/README.md', 'packages/*/docs/*.md');
    expect(pages.flatMap(offendingParagraphs)).toEqual([]);
  });
});
