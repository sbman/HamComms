// Writes the licence notices of every third-party package HamComms ships (the
// API's production dependencies and the web app's, which reach every browser),
// with each package's own licence text. Run by the web app's build:
//
//   node tools/third-party-notices.mjs <output file>
//
// The permissive licences (MIT, BSD, Apache, ISC, …) ask for their notices to
// go with the code; the fonts' SIL Open Font License asks the same.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const output = process.argv[2];
if (!output) {
  console.error('Usage: node tools/third-party-notices.mjs <output file>');
  process.exit(1);
}

const root = path.resolve(import.meta.dirname, '..');
const listed = JSON.parse(
  execFileSync('pnpm', ['licenses', 'list', '--prod', '--recursive', '--json'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  }),
);

const LICENCE_FILE = /^(licen[cs]e|copying|notice)([.-].*)?$/i;

/** The licence and notice files in a package's folder, in a stable order. */
function licenceTexts(dir) {
  let names;
  try {
    names = readdirSync(dir).filter((name) => LICENCE_FILE.test(name));
  } catch {
    return [];
  }
  return names.sort().map((name) => readFileSync(path.join(dir, name), 'utf8').trim());
}

const entries = [];
for (const [licence, packages] of Object.entries(listed)) {
  for (const pkg of packages) {
    if (pkg.name.startsWith('@hamcomms/')) continue;
    pkg.versions.forEach((version, i) => {
      const dir = pkg.paths?.[i] ?? pkg.paths?.[0];
      entries.push({
        name: pkg.name,
        version,
        licence,
        homepage: pkg.homepage ?? null,
        author: typeof pkg.author === 'string' ? pkg.author : (pkg.author?.name ?? null),
        texts: dir ? licenceTexts(dir) : [],
      });
    });
  }
}
entries.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));

const rule = '-'.repeat(78);
const parts = [
  'HamComms: third-party software notices',
  '',
  'HamComms is free software, licensed under the GNU Affero General Public',
  'License, version 3 or later. It includes the following third-party packages,',
  'each under its own licence, reproduced below.',
  '',
  `${entries.length} packages.`,
  '',
];
for (const entry of entries) {
  parts.push(rule, `${entry.name} ${entry.version}`, `Licence: ${entry.licence}`);
  if (entry.author) parts.push(`Author: ${entry.author}`);
  if (entry.homepage) parts.push(`Home page: ${entry.homepage}`);
  parts.push('');
  parts.push(
    entry.texts.length > 0
      ? entry.texts.join('\n\n')
      : `(This package includes no licence file. It is distributed under ${entry.licence}` +
          (entry.author ? `, copyright ${entry.author}` : '') +
          '.)',
  );
  parts.push('');
}

mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
writeFileSync(output, parts.join('\n'));
const missing = entries.filter((e) => e.texts.length === 0).length;
console.log(
  `Wrote notices for ${entries.length} packages to ${output}` +
    (missing ? ` (${missing} without a licence file)` : ''),
);
