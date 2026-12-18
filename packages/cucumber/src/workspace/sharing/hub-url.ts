/** A project on a GitLab or GitHub server, as its address names it: where its settings pages are. */
export interface HostedProject {
  readonly host: string;
  readonly path: string;
}

const HOST = '[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?';
const PORT = '\\d+';
const CREDENTIALS = '[A-Za-z0-9._+-]+(?::[A-Za-z0-9._+-]+)?';
const SEGMENT = '[A-Za-z0-9][A-Za-z0-9._-]*';
const REPOSITORY_PATH = `${SEGMENT}(?:/${SEGMENT})*`;
const DISK_SEGMENT = '[\\p{L}\\p{N}._-]+';
const DISK_PATH = `${DISK_SEGMENT}(?:/${DISK_SEGMENT})*`;

// Each form is whole, character by character: an address goes to git as an argument and its path into pipelines the
// guide writes, so nothing outside these forms may reach either, not an option of git nor a word of the shell. A path on
// disk never reaches a pipeline: it may hold the letters of any language a folder is named in.
const SHORT_SSH = new RegExp(`^git@(${HOST}):(${REPOSITORY_PATH})/?$`);
const SSH = new RegExp(`^ssh://git@(${HOST})(?::${PORT})?/(${REPOSITORY_PATH})/?$`);
const WEB = new RegExp(`^https?://(?:${CREDENTIALS}@)?(${HOST}(?::${PORT})?)/(${REPOSITORY_PATH})/?$`);
const ON_DISK = new RegExp(`^(?:file://)?/${DISK_PATH}/?$`, 'u');

/** Whether an address is one of the forms a repository of results is reached by. */
export function isHubUrl(url: string): boolean {
  return hostedProjectOf(url) !== undefined || ON_DISK.test(url);
}

/** The host and the project path an SSH or HTTPS address names, whatever the host; none for a path on disk or a refused address. */
export function hostedProjectOf(url: string): HostedProject | undefined {
  const found = SHORT_SSH.exec(url) ?? SSH.exec(url) ?? WEB.exec(url);
  if (found === null) return undefined;
  return { host: found[1]!, path: found[2]!.replace(/\.git$/, '') };
}
