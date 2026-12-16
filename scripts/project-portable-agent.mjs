import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBoundedFile } from '../src/catalog-input.mjs';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const pinPath = join(root, 'catalog/portable-agent-pins/code-reviewer.json');
const indexPath = join(root, 'runtime/agents/docs/SKILLS.md');
const start = '<!-- BEGIN GENERATED PORTABLE AGENT INDEX -->';
const end = '<!-- END GENERATED PORTABLE AGENT INDEX -->';
const maxBytes = 8_191;
const maxIndexBytes = 128_000;
const UTF8 = new TextDecoder('utf-8', { fatal: true });
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (cwd, args, binary = false) => execFileSync('git', ['--no-optional-locks', ...args], {
  cwd, encoding: binary ? null : 'utf8', timeout: 2_000, maxBuffer: maxBytes,
  stdio: ['ignore', 'pipe', 'pipe'],
});
const safePath = value => typeof value === 'string' && value.length <= 256 && !value.startsWith('/')
  && !value.split('/').some(part => !part || part === '.' || part === '..')
  && /^[A-Za-z0-9._/-]+$/u.test(value);
const canonical = value => JSON.stringify(value, null, 2) + '\n';
const fail = message => { throw new Error(message); };

function readPin() {
  const bytes = readBoundedFile(pinPath, 4_096, 'portable agent pin', { expectedPath: pinPath });
  let pin;
  try { pin = JSON.parse(UTF8.decode(bytes)); } catch { fail('pin is not valid UTF-8 JSON'); }
  const fields = ['compatibilityPath', 'id', 'loadPolicy', 'path', 'repository', 'revision', 'schema', 'sha256', 'skills'];
  if (Object.keys(pin ?? {}).sort().join('\0') !== fields.sort().join('\0') || pin.schema !== 'agentic-os/portable-agent-pin/v1'
    || pin.id !== 'code-reviewer' || !/^github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(pin.repository ?? '')
    || pin.path !== 'agents/code-reviewer/AGENT.md' || !/^[a-f0-9]{40}$/u.test(pin.revision ?? '')
    || !/^[a-f0-9]{64}$/u.test(pin.sha256 ?? '') || pin.compatibilityPath !== 'skills/code-reviewer/AGENT.md'
    || pin.loadPolicy !== 'on-demand' || !Array.isArray(pin.skills) || pin.skills.length !== 1 || pin.skills[0] !== 'code-review'
    || !bytes.equals(Buffer.from(canonical(pin)))) fail('pin metadata or canonical encoding is invalid');
  return pin;
}

function sourceBytes(pin, sourceRoot) {
  if (!isAbsolute(sourceRoot)) fail('--source-root must be absolute');
  const checkout = realpathSync(sourceRoot), top = realpathSync(git(checkout, ['rev-parse', '--show-toplevel']).trim());
  if (top !== checkout) fail('source root must be the owner checkout root');
  const remote = git(top, ['config', '--get', 'remote.origin.url']).trim()
    .replace(/^git@github\.com:/u, 'github.com/').replace(/^https:\/\/github\.com\//u, 'github.com/')
    .replace(/\.git$/u, '').toLowerCase();
  if (remote !== pin.repository.toLowerCase()) fail('source checkout owner differs from the pin');
  if (git(top, ['rev-parse', '--verify', pin.revision + '^{commit}']).trim() !== pin.revision)
    fail('pinned owner revision is unavailable');
  if (git(top, ['ls-tree', '--format=%(objectmode) %(objecttype)', pin.revision, '--', pin.path]).trim() !== '100644 blob')
    fail('pinned source must be a regular Markdown blob');
  const bytes = git(top, ['show', pin.revision + ':' + pin.path], true);
  if (bytes.length > maxBytes || digest(bytes) !== pin.sha256) fail('pinned owner bytes differ from the recorded digest');
  return bytes;
}

function ensureParent(path, write) {
  const parent = dirname(path);
  if (!existsSync(parent)) {
    if (!write) fail('portable agent projection directory is missing');
    mkdirSync(parent, { recursive: true, mode: 0o755 });
  }
  if (realpathSync(parent) !== parent || !parent.startsWith(root + '/'))
    fail('portable agent projection parent escapes the package or uses a symlink');
}

function prepareProjection(pin, bytes, write) {
  const output = resolve(root, pin.compatibilityPath);
  if (!safePath(pin.compatibilityPath) || relative(root, output).startsWith('..')) fail('projection path escapes the package');
  ensureParent(output, write);
  let previous = null;
  if (existsSync(output)) {
    const stat = lstatSync(output);
    if (!stat.isFile() || stat.isSymbolicLink() || realpathSync(output) !== output) fail('projection must be a regular file');
    previous = readBoundedFile(output, maxBytes, 'portable agent projection', { expectedPath: output });
  }
  if (!write && (!previous || digest(previous) !== pin.sha256 || bytes && !previous.equals(bytes)))
    fail('projection differs from the exact pinned source');
  return { output, previous };
}

function renderIndex(pin) {
  return [
    `- \`${pin.id}\` — owner source \`${pin.repository}:${pin.path}\``,
    `  — revision \`${pin.revision}\`; SHA-256 \`${pin.sha256}\`.`,
    `  — local definition \`${pin.compatibilityPath}\`, loaded on demand; host owns execution and authority.`,
  ].join('\n');
}

function prepareIndex(pin, write) {
  const previous = readBoundedFile(indexPath, maxIndexBytes, 'agent index', { expectedPath: indexPath });
  const text = UTF8.decode(previous), starts = text.split(start).length - 1, ends = text.split(end).length - 1;
  const entry = renderIndex(pin);
  let updated;
  if (!starts && !ends) {
    if (!write) fail('SKILLS.md is missing the generated portable agent index');
    const anchor = '\n## Specialized Contracts\n';
    if (text.split(anchor).length !== 2 || text.includes('## Portable Agent Index'))
      fail('SKILLS.md has no unambiguous portable agent index insertion point');
    const section = ['## Portable Agent Index', '', 'Portable role metadata is discoverable by default. Load one verified local definition only when',
      'selected; definitions carry no model, tools, execution, authority, or independence.', '', start, entry, end, '',].join('\n');
    const offset = text.indexOf(anchor);
    updated = text.slice(0, offset + 1) + section + '\n' + text.slice(offset + 1);
  } else {
    if (starts !== 1 || ends !== 1) fail('SKILLS.md portable agent index markers are ambiguous');
    const at = text.indexOf(start), stop = text.indexOf(end), contentStart = at + start.length + 1;
    if (at >= stop || text[contentStart - 1] !== '\n' || text[stop - 1] !== '\n')
      fail('SKILLS.md portable agent index markers are malformed');
    const actual = text.slice(contentStart, stop - 1);
    if (actual === entry) updated = text;
    else {
      if (!write) fail('SKILLS.md portable agent index differs from the exact pin');
      updated = text.slice(0, contentStart) + entry + '\n' + text.slice(stop);
    }
  }
  const bytes = Buffer.from(updated, 'utf8');
  if (bytes.length > maxIndexBytes) fail('SKILLS.md exceeds the portable agent index budget');
  return { previous, updated: bytes };
}

function writeAtomically(path, bytes, previous, label, limit) {
  const before = existsSync(path) ? lstatSync(path) : null;
  if (before && (!before.isFile() || before.isSymbolicLink())) fail(`${label} must be a regular file`);
  if (before && !readBoundedFile(path, limit, label, { expectedPath: path }).equals(previous)) fail(`${label} changed during preparation`);
  if (!before && previous !== null) fail(`${label} disappeared during preparation`);
  const temporary = join(dirname(path), `.portable-agent-${process.pid}.tmp`);
  let created = false;
  try {
    writeFileSync(temporary, bytes, { flag: 'wx', mode: before ? before.mode & 0o777 : 0o644 });
    created = true;
    if (before) {
      const current = lstatSync(path);
      if (!current.isFile() || current.isSymbolicLink() || current.dev !== before.dev || current.ino !== before.ino
        || !readBoundedFile(path, limit, label, { expectedPath: path }).equals(previous)) fail(`${label} changed before replace`);
    } else if (existsSync(path)) fail(`${label} appeared before replace`);
    renameSync(temporary, path);
  } finally { if (created && existsSync(temporary)) rmSync(temporary); }
}

export function runPortableAgentProjection(args = process.argv.slice(2)) {
  const write = args.includes('--write'), check = args.includes('--check');
  const sourceArgs = args.filter(arg => arg.startsWith('--source-root='));
  if (args.some(arg => !['--write', '--check'].includes(arg) && !arg.startsWith('--source-root='))
    || write === check || sourceArgs.length > 1 || write && sourceArgs.length !== 1 || check && sourceArgs.length)
    fail('usage: node scripts/project-portable-agent.mjs --check | --write --source-root=<owner-checkout>');
  const pin = readPin();
  const bytes = write ? sourceBytes(pin, sourceArgs[0].slice('--source-root='.length)) : null;
  const projection = prepareProjection(pin, bytes, write), index = prepareIndex(pin, write);
  if (write) {
    const currentPin = readBoundedFile(pinPath, 4_096, 'portable agent pin', { expectedPath: pinPath });
    if (JSON.parse(UTF8.decode(currentPin)).revision !== pin.revision) fail('portable agent pin changed during generation');
    writeAtomically(projection.output, bytes, projection.previous, 'portable agent projection', maxBytes);
    if (!index.updated.equals(index.previous)) writeAtomically(indexPath, index.updated, index.previous, 'portable agent index', maxIndexBytes);
  }
  process.stdout.write((write ? 'Generated' : 'Verified') + ' code-reviewer agent projection and index from its exact owner revision.\n');
}

try { runPortableAgentProjection(); }
catch (error) { process.stderr.write('portable agent projection: ' + error.message + '\n'); process.exitCode = 1; }
