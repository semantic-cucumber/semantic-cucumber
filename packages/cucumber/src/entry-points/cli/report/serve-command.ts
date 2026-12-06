import fs from 'node:fs';
import path from 'node:path';
import { CommandContext } from '../command-context';
import type { ServeOptions } from './report-options';

export function runServeCommand(options: ServeOptions, { console, translate, browser }: CommandContext): number {
  const { file } = options;
  if (file === undefined) {
    console.err(`${translate('cli.usageServe')}\n${translate('cli.seeHelp')}`);
    return 1;
  }
  const target = path.resolve(options.sources.root, file);
  if (!fs.existsSync(target)) {
    console.err(translate('cli.fileNotFound', { path: target }));
    return 1;
  }
  browser.serve(
    () => fs.readFileSync(target, 'utf8'),
    (url) => {
      console.out(`\n${translate('cli.reportServed', { url })}\n`);
      if (options.open) browser.open(url);
    },
  );
  return 0;
}
