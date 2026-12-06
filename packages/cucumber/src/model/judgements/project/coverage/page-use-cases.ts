import { showsThePageBeingLeft } from '../../../facts/project/pages';
import { PageRole } from '../../../../vocabulary/page-access';

export interface UseCaseFrame {
  readonly url: string;
  readonly moment?: 'gesture' | 'outcome';
  readonly step?: number;
  readonly gesture?: { readonly verb: string };
  readonly useCase?: string;
}

export interface UseCaseRun {
  readonly frames: readonly UseCaseFrame[];
  readonly passed?: boolean;
  readonly gherkin?: readonly { readonly systems?: readonly { readonly key: string; readonly absent?: boolean }[] }[];
}

export function useCasesByPage(runs: readonly UseCaseRun[], contentPages: ReadonlySet<string>, pageOf: (url: string) => string | undefined): Map<string, Set<string>> {
  const byPage = new Map<string, Set<string>>();
  const note = (page: string, useCase: string): void => void byPage.set(page, (byPage.get(page) ?? new Set()).add(useCase));
  for (const run of runs) {
    let played: string | undefined;
    for (const frame of run.frames) {
      // After a gesture outside a use case, or an event received, what a Then reads is no longer the use case's.
      if (frame.gesture !== undefined) played = frame.useCase;
      const page = pageOf(frame.url);
      if (page === undefined) continue;
      if (frame.useCase !== undefined && !showsThePageBeingLeft(frame)) note(page, frame.useCase);
      else if (played !== undefined && contentPages.has(page) && readsAnElementOf(page, run, frame)) note(page, played);
    }
  }
  return byPage;
}

function readsAnElementOf(page: string, run: UseCaseRun, frame: UseCaseFrame): boolean {
  if (run.passed === false || frame.moment !== 'outcome' || frame.step === undefined) return false;
  return (run.gherkin?.[frame.step]?.systems ?? []).some((system) => system.absent !== true && system.key.startsWith(`dom:${page}::`));
}

export function contentPagesOf(pages: readonly { readonly kind: string; readonly route?: string; readonly role?: string }[]): ReadonlySet<string> {
  return new Set(pages.flatMap((page) => (page.kind === 'page' && page.route !== undefined && (page.role ?? PageRole.CONTENT) === PageRole.CONTENT ? [page.route] : [])));
}
