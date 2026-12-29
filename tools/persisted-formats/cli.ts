import fs from 'node:fs';
import { FROZEN_FORMATS_FILE, asReleased, currentFormats, frozenAgain, frozenFormats, type FrozenFormat } from './frozen-formats';

const USAGE = `usage: npx tsx tools/persisted-formats/cli.ts write|released
  write      freezes the shape of the kept files: read the diff of formats.json before committing it
  released   marks the frozen numbers as published, once a version that writes them is on npm`;

const action = process.argv[2];
if (action === 'write') freeze();
else if (action === 'released') save(asReleased(frozenFormats()));
else {
  console.error(USAGE);
  process.exitCode = 2;
}

function freeze(): void {
  const written = frozenAgain(fs.existsSync(FROZEN_FORMATS_FILE) ? frozenFormats() : {}, currentFormats());
  if ('formats' in written) return save(written.formats);
  console.error(`Nothing written. A published version wrote these files in this number, and their shape changed: ${written.refused.join(', ')}. Raise the number and write the step that reads the former one.`);
  process.exitCode = 1;
}

function save(formats: Readonly<Record<string, FrozenFormat>>): void {
  fs.writeFileSync(FROZEN_FORMATS_FILE, `${JSON.stringify(formats, null, 2)}\n`);
}
