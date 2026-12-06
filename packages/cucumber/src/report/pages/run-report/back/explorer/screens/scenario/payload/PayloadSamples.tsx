import { MaskedText } from '../../../../../../../ui/components/MaskedText';
import { usePageContext } from '../../../../../../../shell/start/page-context';
import type { PayloadCell, RequestLine, SamplesView } from './payload-view';
import { shownAt } from '../../../../../../../ui/text/shown';
import type { ViewText } from '../../../../../../../../support/view-text';

/** The field a place of the screen names, or no mark where the screen showing the samples names none. */
function markAt(path: string | undefined, field: string): { readonly 'data-shown'?: string } {
  return path === undefined ? {} : shownAt(`${path}.${field}`);
}

function at(path: string | undefined, field: string): string | undefined {
  return path === undefined ? undefined : `${path}.${field}`;
}

/** The samples of an effect, as their view decided to read them: calls, changed records, a table, or each as it is. */
export function PayloadSamples({ view, path }: { readonly view: SamplesView; readonly path?: string }) {
  const { translate } = usePageContext();
  if (view.kind === 'requests')
    return (
      <>
        {view.groups.map((group, index) => (
          <div class="req">
            <div class="req-group-h" {...markAt(at(path, `groups.${index}`), 'head')}>
              {translate(group.head)}
            </div>
            {group.requests.map((request, rank) => (
              <Request request={request} path={at(path, `groups.${index}.requests.${rank}`)} />
            ))}
            <Response response={group.response} path={at(path, `groups.${index}`)} />
          </div>
        ))}
      </>
    );
  if (view.kind === 'changes') return <ChangedRecords view={view} path={path} />;
  if (view.kind === 'table') return <SamplesTable view={view} path={path} />;
  return (
    <>
      {view.items.map((item, index) => {
        const itemPath = at(path, `items.${index}`);
        return item.kind === 'raw' ? (
          <pre class="uc-silent-p" {...markAt(itemPath, 'text')}>
            <MaskedText text={item.text} />
          </pre>
        ) : (
          <div class="req">
            <Request request={item} path={itemPath} />
            <Response response={item.response} path={itemPath} />
          </div>
        );
      })}
    </>
  );
}

function Request({ request, path }: { readonly request: RequestLine; readonly path: string | undefined }) {
  return (
    <>
      <div class="req-head">
        <span class="req-m" {...markAt(path, 'method')}>
          {request.method}
        </span>
        <span class="req-url" {...markAt(path, 'url')}>
          <MaskedText text={request.url} />
        </span>
        {request.status !== undefined && (
          <span class={`req-code http-${request.status.tone}`} {...markAt(path, 'status')}>
            {request.status.code}
          </span>
        )}
      </div>
      {request.body !== null && (
        <pre class="uc-silent-p" {...markAt(path, 'body')}>
          <MaskedText text={request.body} />
        </pre>
      )}
    </>
  );
}

function Response({ response, path }: { readonly response: ViewText | null; readonly path: string | undefined }) {
  const { translateKey, translate } = usePageContext();
  if (response === null) return null;
  return (
    <>
      <div class="req-resp">{translateKey('box.response')}</div>
      <pre class="uc-silent-p" {...markAt(path, 'response')}>
        <MaskedText text={translate(response)} />
      </pre>
    </>
  );
}

function Cell({ cell }: { readonly cell: PayloadCell | undefined }) {
  if (cell === null || cell === undefined) return <span class="tbl-nil">∅</span>;
  return cell.block ? (
    <pre class="tbl-pre">
      <MaskedText text={cell.text} />
    </pre>
  ) : (
    <MaskedText text={cell.text} />
  );
}

function ChangedRecords({ view, path }: { readonly view: Extract<SamplesView, { kind: 'changes' }>; readonly path: string | undefined }) {
  const { translateKey } = usePageContext();
  return (
    <>
      {view.records.map((record, index) => {
        const recordPath = at(path, `records.${index}`);
        return (
          <div class="overflow-auto">
            {record.index !== null && record.index !== 0 && (
              <div class="cs-idx" {...markAt(recordPath, 'index')}>
                {translateKey('box.record', { index: record.index })}
              </div>
            )}
            <table class="tbl">
              <thead>
                <tr>
                  <th>{translateKey('box.field')}</th>
                  <th>{translateKey('box.before')}</th>
                  <th>{translateKey('box.after')}</th>
                </tr>
              </thead>
              <tbody>
                {record.fields.map((field, rank) => {
                  const fieldPath = at(recordPath, `fields.${rank}`);
                  return (
                    <tr>
                      <td class="tbl-k" {...markAt(fieldPath, 'field')}>
                        {field.field}
                      </td>
                      <td class={field.changed ? 'd2-del' : ''} {...markAt(fieldPath, 'before')}>
                        <Cell cell={field.before} />
                      </td>
                      <td class={field.changed ? 'd2-add' : ''} {...markAt(fieldPath, 'after')}>
                        <Cell cell={field.after} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
    </>
  );
}

function SamplesTable({ view, path }: { readonly view: Extract<SamplesView, { kind: 'table' }>; readonly path: string | undefined }) {
  if (view.transposed)
    return (
      <div class="overflow-auto">
        <table class="tbl">
          <tbody>
            {view.headers.length > 0 && (
              <tr>
                <th></th>
                {view.headers.map((header, index) => (
                  <th {...markAt(path, `headers.${index}`)}>{header}</th>
                ))}
              </tr>
            )}
            {view.columns.map((column, index) => (
              <tr>
                <td class="tbl-k" {...markAt(path, `columns.${index}`)}>
                  {column}
                </td>
                {view.rows.map((row, rank) => (
                  <td {...markAt(path, `rows.${rank}.${index}`)}>
                    <Cell cell={row[index]} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return (
    <div class="overflow-auto">
      <table class="tbl">
        <thead>
          <tr>
            {view.columns.map((column, index) => (
              <th {...markAt(path, `columns.${index}`)}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.rows.map((row, rank) => (
            <tr>
              {row.map((cell, index) => (
                <td {...markAt(path, `rows.${rank}.${index}`)}>
                  <Cell cell={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
