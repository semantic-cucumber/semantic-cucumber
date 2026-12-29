import { gitTextOf, type HubRefused } from '../../workspace/sharing/hub-refused';

/** Under a refusal printed, git's own words, each line set in: git pads its `remote:` lines with spaces. */
export function writeGitTextUnder(refused: HubRefused, write: (line: string) => void): void {
  (gitTextOf(refused.refusal, refused.said) ?? '')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line !== '')
    .forEach((line) => write(`  ${line}`));
}
