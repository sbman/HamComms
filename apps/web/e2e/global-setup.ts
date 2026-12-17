import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { CLAIMS_DIR } from './helpers.ts';

/**
 * Full-stack tests use the development database: re-seed the test users so
 * every run starts from the same accounts. Requires `pnpm services:up` and
 * `pnpm db:migrate` first (pnpm dev does both).
 */
export default function globalSetup() {
  const root = path.resolve(import.meta.dirname, '../../..');
  execSync('pnpm db:seed', { cwd: root, stdio: 'inherit' });
  // The seed made fresh recovery codes, so every code is free again.
  rmSync(CLAIMS_DIR, { recursive: true, force: true });
}
