import { writeForItsOwner } from './server-access-file';

/**
 * Sends the browser to an address through a file of the user's. Given the address itself, the command that opens it
 * would show its ticket to every account of the machine, in the list of processes. Nothing opens when the file cannot be
 * written: the address is already on screen.
 */
export function openThrough(file: string, address: string, open: (target: string) => void, platform: NodeJS.Platform = process.platform): void {
  // Windows shows the command line of a process to its own account only.
  if (platform === 'win32') {
    open(address);
    return;
  }
  try {
    writeForItsOwner(file, `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>semantic-cucumber</title><script>location.replace(${JSON.stringify(address)})</script>`);
  } catch {
    return;
  }
  open(file);
}
