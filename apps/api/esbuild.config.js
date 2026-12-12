import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts', 'src/seed.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: 'dist',
  packages: 'external',
  sourcemap: true,
  alias: {
    '@aih/shared': '../../packages/shared/src/index.ts',
  },
});
