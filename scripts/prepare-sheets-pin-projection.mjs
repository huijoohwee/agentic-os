import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const snapshotPath = 'sheets/invocation-catalog.json';
const paths = new Set([
  snapshotPath,
  'sheets/dist/artifact-manifest.json',
  'sheets/dist/floating-panel.mjs',
  'sheets/dist/sw.js',
]);
const maxPatchBytes = 96_000;

const run = (cwd, executable, args, input) => execFileSync(executable, args, {
  cwd, timeout: 120_000, maxBuffer: 4 * 1024 * 1024, input,
});
const git = (root, args, input) => run(root, 'git', args, input);
const gitPaths = (bytes) => bytes.toString().split('\0').filter(Boolean);
const readJson = (root, file) => JSON.parse(readFileSync(join(root, file), 'utf8'));

function verifyPaths(files) {
  if (!files.includes(snapshotPath) || files.some(file => !paths.has(file))) {
    throw new Error('Expected only registered Sheets invocation projection paths');
  }
}

export function makeSheetsProjection(root, revision) {
  run(root, 'npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund']);
  const lock = readJson(root, 'package-lock.json');
  if (lock.packages['node_modules/agentic-os']?.resolved
    !== 'https://codeload.github.com/huijoohwee/agentic-os/tar.gz/' + revision) {
    throw new Error('Sheets lockfile must use the selected Agentic OS release');
  }
  const source = readFileSync(join(root, 'node_modules/agentic-os/catalog/invocation.json'));
  const snapshot = readJson(root, snapshotPath);
  snapshot.revision = revision;
  snapshot.sourceSha256 = 'sha256:' + createHash('sha256').update(source).digest('hex');
  snapshot.entries = JSON.parse(source).entries.map(entry => ({
    token: entry.token,
    summary: entry.summary,
    subject: entry.kind[0].toUpperCase() + entry.kind.slice(1),
    verb: entry.action || 'Unspecified',
    object: entry.accepts?.join(', ') || entry.name || entry.value || 'Unspecified',
  }));
  writeFileSync(join(root, snapshotPath), JSON.stringify(snapshot, null, 2) + '\n');
  run(root, 'npm', ['run', 'build:sheets']);
  verifyPaths(gitPaths(git(root, ['diff', '--name-only', '-z'])));
  if (git(root, ['ls-files', '--others', '--exclude-standard']).length
    || git(root, ['diff', '--summary']).length) {
    throw new Error('Unexpected file or mode change in the Sheets projection');
  }
  const patch = git(root, ['diff', '--binary', '--no-ext-diff']);
  if (patch.length > maxPatchBytes) throw new Error('Sheets projection exceeds the patch budget');
  return patch.toString('base64');
}

export function applySheetsProjection(root, encoded, base, patchBase) {
  if (base !== patchBase || !encoded || encoded.length > (maxPatchBytes / 3) * 4
    || !/^[A-Za-z0-9+/]+={0,2}$/u.test(encoded)) {
    throw new Error('Sheets projection is missing, stale or outside the patch budget');
  }
  const patch = Buffer.from(encoded, 'base64');
  if (patch.toString('base64') !== encoded) throw new Error('Invalid Sheets projection encoding');
  const entries = gitPaths(git(root, ['apply', '--numstat', '-z'], patch));
  const files = entries.map(entry => entry.match(/^(?:\d+|-)\t(?:\d+|-)\t([^\t]+)$/u)?.[1] ?? '');
  verifyPaths(files);
  if (new Set(files).size !== files.length || git(root, ['apply', '--summary'], patch).length) {
    throw new Error('Unexpected file or mode change in the Sheets projection');
  }
  git(root, ['apply', '--index', '--check'], patch);
  git(root, ['apply', '--index'], patch);
}
