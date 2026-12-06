import type { MessageKey, Translate } from '../../i18n';
import type { RunAddress } from '../../workspace/history/run-repository';

/** A page that says one sentence: what an address answers when there is nothing to show there. */
export function messagePage(text: string): string {
  return `<!doctype html><meta charset="utf-8"><p>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`;
}

/** What an address that names a branch and a stack answers when no run is kept there. */
export function noBranchRunPage(translate: Translate<MessageKey>, name: string, { track, stack }: RunAddress): string {
  return messagePage(stack === '' ? translate('projects.noBranchRunNoStack', { name, track }) : translate('projects.noBranchRun', { name, track, stack }));
}
