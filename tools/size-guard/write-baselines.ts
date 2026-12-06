import fs from 'node:fs';
import { baselineOf } from './size-ratchet';
import { FILE_BASELINE_FILE, FILE_THRESHOLD, FUNCTION_BASELINE_FILE, FUNCTION_THRESHOLD, repositoryFiles, repositoryFunctions } from './repository-sources';

// Run after a file moved or something long was cut: the diff of the baselines is read at the commit.
const write = (file: string, baseline: object) => fs.writeFileSync(file, `${JSON.stringify(baseline, null, 2)}\n`);
write(FUNCTION_BASELINE_FILE, baselineOf(repositoryFunctions(), FUNCTION_THRESHOLD));
write(FILE_BASELINE_FILE, baselineOf(repositoryFiles(), FILE_THRESHOLD));
