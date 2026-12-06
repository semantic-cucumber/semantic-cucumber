import type { ComponentChildren } from 'preact';
import { shownAt } from '../text/shown';

/** A part folded under its summary, opened by the reader: the browser keeps it open or shut, the component does not. */
export function Disclosure(props: {
  readonly summary: ComponentChildren;
  readonly path?: string;
  readonly class?: string;
  readonly children: ComponentChildren;
}) {
  return (
    <details class={props.class}>
      <summary {...(props.path === undefined ? {} : shownAt(props.path))}>{props.summary}</summary>
      {props.children}
    </details>
  );
}
