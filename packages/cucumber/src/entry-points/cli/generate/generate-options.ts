import type { OptionSpecification } from '../command-line/command-line';
import { combined, ROOT } from '../command-line/project-options';

const GENERATED = combined(ROOT, { flags: ['--dry-run'], values: ['--infra', '--base-url'] });

/** Each form reads its own options: `--family` names a system, never a page. */
export const GENERATE_SPECIFICATIONS: Readonly<Record<'use-case' | 'actor' | 'system' | 'table' | 'page', OptionSpecification>> = {
  'use-case': combined(GENERATED, { flags: [], values: ['--description', '--name', '--domain', '--route', '--message', '--new-message', '--page', '--access'] }),
  actor: combined(GENERATED, { flags: [], values: ['--kind'] }),
  system: combined(GENERATED, { flags: ['--with-behaviour'], values: ['--family', '--domain', '--mount-path'] }),
  table: combined(GENERATED, { flags: [], values: ['--db', '--domain', '--store'] }),
  page: combined(GENERATED, { flags: ['--whole-screen'], values: ['--route', '--scope', '--access', '--role'] }),
};
