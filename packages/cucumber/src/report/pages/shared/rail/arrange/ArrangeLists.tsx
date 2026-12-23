import { ProjectMark } from '../../../../ui/components/ProjectMark';
import { shownAt } from '../../../../ui/text/shown';
import type { ArrangeGroup, ArrangeWritten } from './arrange-gestures';

// A path is laid out right to left to keep its end in sight (`direction: rtl`): these marks keep its slashes where written.
const LEFT_TO_RIGHT = '\u200e';

/** The projects of the dialog, under their application, each ticked or not and what saving would do to it. */
export function ArrangeRows({ groups }: { readonly groups: readonly ArrangeGroup[] }) {
  return (
    <>
      {groups.map((group, groupIndex) => {
        const at = `screen.groups.${groupIndex}`;
        return (
          <div class="arr-group">
            <h3 {...shownAt(`${at}.heading`)}>{group.heading}</h3>
            {group.rows.map((row, rowIndex) => {
              const path = `${at}.rows.${rowIndex}`;
              return (
                <label class={`arr-row${row.on ? ' on' : ''}`} key={row.id}>
                  {/* A ticked box carries its attribute too: the box's state alone, which Preact sets, would leave it out. */}
                  <input type="checkbox" data-id={row.id} checked={row.on} ref={(box) => void box?.toggleAttribute('checked', row.on)} />
                  <ProjectMark mark={row.mark} path={`${path}.mark.letters`} />
                  <span class="arr-text">
                    <b {...shownAt(`${path}.name`)}>{row.name}</b>
                    <small {...shownAt(`${path}.path`)}>{`${LEFT_TO_RIGHT}${row.path}${LEFT_TO_RIGHT}`}</small>
                  </span>
                  {row.note === null ? null : (
                    <span class={`arr-${row.note.tone}`} {...shownAt(`${path}.note.text`)}>
                      {row.note.text}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        );
      })}
    </>
  );
}

/** The files the server wrote, each with its outcome and the lines changed. */
export function WrittenFiles({ written }: { readonly written: ArrangeWritten }) {
  return (
    <>
      {written.files.map((file, index) => {
        const path = `written.files.${index}`;
        return (
          <li>
            <b {...shownAt(`${path}.project`)}>{file.project}</b>
            <code class="arr-path" {...shownAt(`${path}.file`)}>
              {file.file}
              {file.outcome === null ? null : (
                <>
                  {' '}
                  <em {...shownAt(`${path}.outcome`)}>{file.outcome}</em>
                </>
              )}
            </code>
            <pre>
              {file.removed === null ? null : (
                <span class="del" {...shownAt(`${path}.removed`)}>
                  {file.removed}
                </span>
              )}
              {file.added === null ? null : (
                <span class="add" {...shownAt(`${path}.added`)}>
                  {file.added}
                </span>
              )}
            </pre>
          </li>
        );
      })}
    </>
  );
}
