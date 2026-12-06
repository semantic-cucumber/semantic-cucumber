import { OFFICIAL } from './official-links';

const PROTOCOL = /^https?:\/\/(?:www\.)?/;
const GITHUB = 'github.com/';
const OUR_ADDRESSES = ['semantic-cucumber.dev', 'npmjs.com/package/', 'github.com/semantic-cucumber', 'marketplace.visualstudio.com/items'];
const BINARY = /\.(png|jpe?g|gif|webp|ico|svgz|woff2?|ttf|otf|eot|vsix|zip|gz|tgz|pdf|mp4|webm|sqlite)$/i;
const NOT_OURS = /(^|\/)(\.yalc|node_modules|\.git)\//;

/** A text with an official address replaced, in every form a reader or a tool writes it. */
export function replacedLinks(text: string, from: string, to: string): { readonly text: string; readonly count: number } {
  let count = 0;
  // Followed by a dot and a letter, it is a longer domain, save for the .git a clone address ends with.
  const address = new RegExp(`(?<![\\w.@-])(git\\+)?(https?:\\/\\/)?(?:www\\.)?${escaped(from.replace(PROTOCOL, ''))}(?![\\w-]|\\.(?!git\\b)\\w)`, 'g');
  let replaced = text.replace(address, (_whole, gitPlus: string | undefined, protocol: string | undefined) => {
    count += 1;
    return `${gitPlus ?? ''}${protocol === undefined ? to.replace(PROTOCOL, '') : to}`;
  });
  const fromPath = githubPath(from);
  const toPath = githubPath(to);
  if (fromPath !== undefined && toPath !== undefined) {
    replaced = replaced.replace(new RegExp(`git@github\\.com:${escaped(fromPath)}(?![\\w-])`, 'g'), () => {
      count += 1;
      return `git@github.com:${toPath}`;
    });
  }
  return { text: replaced, count };
}

export interface LinkChange {
  readonly from: string;
  readonly to: string;
}

export interface FileReplacement {
  readonly file: string;
  readonly text: string;
  readonly count: number;
}

/** What a replacement writes: each text file holding an address that changes, with its new text. */
export function replacementPlan(files: readonly { readonly file: string; readonly text: string }[], changes: readonly LinkChange[]): FileReplacement[] {
  return files
    .filter(({ text }) => !text.includes('\0'))
    .map(({ file, text }) =>
      changes.reduce<FileReplacement>((current, { from, to }) => {
        const replaced = replacedLinks(current.text, from, to);
        return { file, text: replaced.text, count: current.count + replaced.count };
      }, { file, text, count: 0 }),
    )
    .filter(({ count }) => count > 0);
}

/**
 * The addresses of ours a text cuts and joins to something else: a replacement would miss them, since the official
 * address never appears whole. Starting from a whole official address, the site as the base of its pages, is fine.
 */
export function piecewiseLinks(text: string): string[] {
  const cut = [...text.matchAll(/https?:\/\/[^\s"'`<>()\]$]*/g)].filter((match) => {
    const token = match[0];
    const after = text.slice(match.index + token.length);
    const joined = after.startsWith('${') || /^["'`]\s*\+/.test(after);
    return joined && OUR_ADDRESSES.some((ours) => token.includes(ours)) && !Object.values(OFFICIAL).some((official) => token.startsWith(official));
  });
  return [...new Set(cut.map((match) => match[0]))];
}

/** Whether a replacement reads a file: a text of ours, not a binary nor a copy of an installed package. */
export function isTextFile(file: string): boolean {
  return !BINARY.test(file) && !NOT_OURS.test(file);
}

function githubPath(address: string): string | undefined {
  const bare = address.replace(PROTOCOL, '');
  return bare.startsWith(GITHUB) ? bare.slice(GITHUB.length) : undefined;
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
