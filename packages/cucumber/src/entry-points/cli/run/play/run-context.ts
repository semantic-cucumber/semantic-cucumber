import type { MessageKey, Translate } from '../../../../i18n';
import type { Console } from '../../console';
import type { RunOptions } from '../run-options';
import type { RunHost } from './run-host';

export interface RunContext {
  readonly options: RunOptions;
  readonly console: Console;
  readonly translate: Translate<MessageKey>;
  readonly host: RunHost;
}
