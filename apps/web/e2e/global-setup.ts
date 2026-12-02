import { execSync } from 'node:child_process';
import path from 'node:path';

/**
 * Full-stack tests use the development database: re-seed the test users so
 * every run starts from the same accounts. Requires `pnpm services:up` and
 * `pnpm db:migrate` first (pnpm dev does both).
 */
export default function globalSetup() {
  const root = path.resolve(import.meta.dirname, '../../..');
  execSync('pnpm db:seed', { cwd: root, stdio: 'inherit' });
}
