import { MistypedConfiguration, describeMistypedValues } from '../../configuration/project/schema/configuration-problems';
import { shownPath } from '../../configuration/project/shown-path';
import { OtherFormat } from '../../support/failures/other-format';
import { NotJson, isRefusedInput } from '../../support/failures/refused-input';
import { isUnreadableFeature, type GherkinProblem, type UnreadableFeature } from '../../support/failures/unreadable-feature';
import { isUnusableFile, outOfRoomCodeOf, type UnusableFile } from '../../support/failures/unusable-file';
import { isReportFailed } from '../../support/failures/report-failed';
import type { MessageKey, Translate } from '../../i18n';

/** A file the command could not use, said as a path and not as a Node stack; undefined for any other failure. */
export function describedFailure(error: unknown, translate: Translate<MessageKey>): string | undefined {
  if (isReportFailed(error)) return describedFailure(error.cause, translate) ?? (isRefusedInput(error.cause) ? error.cause.message : undefined);
  if (error instanceof NotJson) return translate('mountPath.file.notJson', { file: shownPath(error.file) });
  if (error instanceof OtherFormat) return describeOtherFormat(error, translate);
  if (error instanceof MistypedConfiguration) return describeMistypedValues(error.mistyped, translate, error.source);
  if (isUnreadableFeature(error)) return describeUnreadableFeature(error, translate);
  const outOfRoom = outOfRoomCodeOf(error);
  if (outOfRoom !== undefined) return translate(outOfRoom === 'EMFILE' ? 'cli.tooManyFiles' : 'cli.diskFull');
  return isUnusableFile(error) ? translate(UNUSABLE_FILE[error.code], { path: shownPath(error.path) }) : undefined;
}

function describeOtherFormat({ file, format, known }: OtherFormat, translate: Translate<MessageKey>): string {
  return translate(format > known ? 'cli.newerFormat' : 'cli.olderFormat', { file: shownPath(file), format: String(format), known: String(known) });
}

function describeUnreadableFeature({ problems }: UnreadableFeature, translate: Translate<MessageKey>): string {
  const placeOf = ({ file, line }: GherkinProblem): string => (line === undefined ? shownPath(file) : `${shownPath(file)}:${line}`);
  return problems.map((problem) => translate('cli.unreadableFeature', { place: placeOf(problem), reason: problem.reason })).join('\n');
}

const UNUSABLE_FILE: Readonly<Record<UnusableFile['code'], MessageKey>> = {
  EACCES: 'cli.cannotRead',
  EPERM: 'cli.cannotRead',
  EROFS: 'cli.cannotRead',
  EEXIST: 'cli.fileInTheWay',
  ENOTDIR: 'cli.fileInTheWay',
  EISDIR: 'cli.isFolder',
  ERR_FS_EISDIR: 'cli.isFolder',
};
