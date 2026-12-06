import { projectMark, type ProjectMark } from '../components/project-mark';
import { escapeHtml } from '../../../support/html-escape';

/** The attribute that names the field of the page's view an element shows. */
export function shownAt(path: string): string {
  return ` data-shown="${path}"`;
}

/** A project's mark: its two letters on its own hue. */
export function markOf(name: string, key: string, size: 'small' | 'large' = 'small'): string {
  return markHtml(projectMark(name, key), size);
}

/** A mark already worked out, `shownAt` naming where a view holds its letters. */
function markHtml(mark: ProjectMark, size: 'small' | 'large' = 'small', shownAt = ''): string {
  return `<span class="mark${size === 'large' ? ' mark-large' : ''}" style="--hue:${mark.hue}" aria-hidden="true"${shownAt}>${escapeHtml(mark.letters)}</span>`;
}
