import { numberIn, readFormat, type PersistedFormat } from '../../../support/files/persisted-format';
import { SNAPSHOT_FORMAT, type ProjectSnapshot } from './project-snapshot';

const LINE_FORMAT: PersistedFormat = {
  current: SNAPSHOT_FORMAT,
  numberOf: (content) => numberIn(content, 'format') ?? numberIn(content, 'version'),
  steps: { 1: fromFormat1 },
};

/** The snapshot a line of a history holds; none for a line of a later version. */
export function snapshotIn(content: unknown): ProjectSnapshot | undefined {
  const reading = readFormat(content, LINE_FORMAT);
  return reading.kind === 'read' ? (reading.content as ProjectSnapshot) : undefined;
}

interface SnapshotOfFormat1 extends Omit<ProjectSnapshot, 'format' | 'libraryVersion' | 'measuredBy' | 'played' | 'useCases'> {
  readonly version: 1;
  readonly library?: string;
  readonly source: { readonly kind: 'local' | 'ci'; readonly name: string };
  readonly stack: string;
  readonly stackTags?: string;
  readonly actions: ProjectSnapshot['useCases'];
}

function fromFormat1(content: unknown): ProjectSnapshot {
  const { version: _version, library, source, stack, stackTags, actions, ...kept } = content as SnapshotOfFormat1;
  return {
    ...kept,
    format: 2,
    ...(library === undefined ? {} : { libraryVersion: library }),
    measuredBy: { kind: source.kind, id: source.name },
    played: { stack, ...(stackTags === undefined ? {} : { tags: stackTags }) },
    useCases: actions,
  };
}
