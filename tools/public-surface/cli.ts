import { currentSurface, writeFrozenSurface } from './public-surface';

if (process.argv[2] !== 'write') {
  console.error('usage: npx tsx tools/public-surface/cli.ts write   (freezes the decided surface: read the diff of surface.json before committing it)');
  process.exit(2);
}
writeFrozenSurface(currentSurface());
