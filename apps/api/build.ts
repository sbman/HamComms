// `pnpm --filter @hamcomms/api build`: bundles the API and its command-line
// scripts into dist/ for the production image (TR-11.1). npm packages stay
// external (installed in the image); the workspace's own TypeScript, such as
// @hamcomms/shared, is bundled in.
import { rm } from 'node:fs/promises';
import { build, type Plugin } from 'esbuild';

const externalPackages: Plugin = {
  name: 'external-packages',
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, (args) =>
      args.path.startsWith('@hamcomms/') ? undefined : { path: args.path, external: true },
    );
  },
};

await rm('dist', { recursive: true, force: true });
await build({
  // Every entry sits directly in dist/, the same depth below the repository
  // root as src/, so paths found from import.meta.dirname still work.
  entryPoints: {
    server: 'src/server.ts',
    migrate: 'src/scripts/migrate.ts',
    'invite-admin': 'src/scripts/invite-admin.ts',
    'backup-now': 'src/scripts/backup-now.ts',
    'purge-audit': 'src/scripts/purge-audit.ts',
    'backup-restore': 'src/scripts/backup-restore.ts',
    'send-test-email': 'src/scripts/send-test-email.ts',
  },
  outdir: 'dist',
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'node',
  target: 'node24',
  sourcemap: true,
  plugins: [externalPackages],
  logLevel: 'info',
});
