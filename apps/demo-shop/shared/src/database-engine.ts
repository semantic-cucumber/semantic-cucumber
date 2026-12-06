export type DatabaseEngine = 'mysql' | 'postgres';

const ENGINES_BY_SCHEME: Readonly<Record<string, DatabaseEngine>> = {
  'mysql:': 'mysql',
  'postgres:': 'postgres',
  'postgresql:': 'postgres',
};

// The scheme of the URL is the only switch: the same service image runs on either
// engine, and the stack chooses by the URL it hands over.
export function databaseEngineOf(databaseUrl: string): DatabaseEngine {
  const scheme = schemeOf(databaseUrl);
  const engine = ENGINES_BY_SCHEME[scheme];
  if (engine === undefined) {
    const supported = Object.keys(ENGINES_BY_SCHEME).map((known) => `${known}//`).join(', ');
    throw new Error(`Unsupported database URL scheme "${scheme}//": expected one of ${supported}.`);
  }
  return engine;
}

function schemeOf(databaseUrl: string): string {
  try {
    return new URL(databaseUrl).protocol;
  } catch {
    throw new Error(`Invalid database URL: "${databaseUrl}".`);
  }
}
