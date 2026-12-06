import type { ProjectMark as Mark } from './project-mark';
import { shownAt } from '../text/shown';

/** A project's two letters on its own hue: a switch shows before a name is read. */
export function ProjectMark({ mark, path, large = false }: { readonly mark: Mark; readonly path?: string; readonly large?: boolean }) {
  return (
    <span class={large ? 'mark mark-large' : 'mark'} style={`--hue:${mark.hue}`} aria-hidden="true" {...(path === undefined ? {} : shownAt(path))}>
      {mark.letters}
    </span>
  );
}
