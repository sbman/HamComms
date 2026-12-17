// Fails if any dependency uses a license that isn't known to be compatible with
// HamComms's AGPL-3.0-or-later license (TR-1.7). Run with `pnpm check:licenses`.
//
// To allow a new license, confirm it is AGPL-3.0 compatible, add it below, and
// record the decision in CLAUDE.md.
import { execFileSync } from 'node:child_process';

const ALLOWED = new Set([
  '0BSD',
  'AGPL-3.0-only',
  'AGPL-3.0-or-later',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC-BY-4.0', // data files only, e.g. browser-support tables
  'CC0-1.0',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'ISC',
  'LGPL-2.1-or-later',
  'LGPL-3.0-only',
  'LGPL-3.0-or-later',
  'MIT',
  'MIT-0',
  'MPL-2.0',
  'OFL-1.1',
  'PostgreSQL',
  'Python-2.0',
  'Unlicense',
  'Zlib',
]);

// Accepts SPDX expressions such as "(MIT OR Apache-2.0)" or "MIT AND Zlib".
function isAllowed(expression) {
  const cleaned = expression.replace(/[()]/g, '').trim();
  return cleaned
    .split(/\s+OR\s+/)
    .some((option) => option.split(/\s+AND\s+/).every((id) => ALLOWED.has(id.trim())));
}

const output = execFileSync('pnpm', ['licenses', 'list', '--json', '--recursive'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
const byLicense = JSON.parse(output);

const problems = [];
let count = 0;
for (const [license, packages] of Object.entries(byLicense)) {
  count += packages.length;
  if (!isAllowed(license)) {
    for (const pkg of packages)
      problems.push(`  ${pkg.name}@${pkg.versions.join(', ')}: ${license}`);
  }
}

if (problems.length > 0) {
  console.error('Dependencies with licenses not on the AGPL-compatible allow list:');
  console.error(problems.join('\n'));
  process.exit(1);
}

console.log(`License check passed: ${count} packages, all AGPL-3.0 compatible.`);
