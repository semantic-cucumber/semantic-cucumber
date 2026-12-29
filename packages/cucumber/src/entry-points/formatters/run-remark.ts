import type { MessageKey } from '../../i18n';
import type { RunNotKept } from '../../workspace/history/run-history';

export const RUN_REMARK_KEYS = { 'newer-store': 'run.storeNewer', 'not-written': 'run.notKept', 'unknown-identity': 'run.identityUnknown', 'other-address': 'run.otherAddress' } as const satisfies Record<RunNotKept, MessageKey>;
