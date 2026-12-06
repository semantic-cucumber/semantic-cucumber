import { usePageContext, type ViewText } from '../../shell/start/page-context';
import { shownAt } from '../text/shown';

/**
 * A text of the view or of the catalog, said in the reader language. Some wordings of the catalog carry their own
 * markup (a name in bold): `markup` places it as such, their parameters already escaped by the view.
 */
export function Text(props: {
  readonly said: ViewText;
  readonly path?: string;
  readonly class?: string;
  readonly tag?: 'span' | 'div' | 'p' | 'b' | 'th';
  readonly markup?: boolean;
}) {
  const { translate } = usePageContext();
  const Tag = props.tag ?? 'span';
  const shown = props.path === undefined ? {} : shownAt(props.path);
  if (props.markup === true) return <Tag class={props.class} {...shown} dangerouslySetInnerHTML={{ __html: translate(props.said) }} />;
  return (
    <Tag class={props.class} {...shown}>
      {translate(props.said)}
    </Tag>
  );
}
