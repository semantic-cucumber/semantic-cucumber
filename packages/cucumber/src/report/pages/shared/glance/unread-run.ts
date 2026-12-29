import type { MessageKey } from '../../../../i18n/catalogs';
import type { UnreadModel } from '../../../../model/judgements/project/project-glance';

/** Why a page shows no run where one is kept. */
export function unreadRunKey({ newer }: UnreadModel): MessageKey {
  return newer ? 'splash.glance.newer' : 'splash.glance.unread';
}
