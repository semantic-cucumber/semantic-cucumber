import { replayProjects } from './round-trip-parts';

// The other projects are replayed by `npm run test:paths`.
replayProjects(['customers', 'shipping']);
