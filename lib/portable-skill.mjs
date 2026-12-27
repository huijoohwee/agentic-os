import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBoundedFile } from '../src/catalog-input.mjs';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const pinRoot = join(root, 'catalog/portable-skill-pins');
const indexPath = join(root, 'runtime/agents/docs/SKILLS.md');
const maxBytes = 8_191;
const maxIndexBytes = 128_000;
const indexStart = '<!-- BEGIN GENERATED PORTABLE SKILL INDEX -->';
const indexEnd = '<!-- END GENERATED PORTABLE SKILL INDEX -->';
const fail = message => { throw new Error(message); };
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const UTF8 = new TextDecoder('utf-8', { fatal: true });
const git = (cwd, args, binary = false) => execFileSync('git', ['--no-optional-locks', ...args], {
  cwd, encoding: binary ? null : 'utf8', timeout: 2_000, maxBuffer: maxBytes,
  stdio: ['ignore', 'pipe', 'pipe'],
});
const relativeFile = value => typeof value === 'string' && value.length <= 256
  && !value.startsWith('/') && !value.split('/').some(part => !part || part === '.' || part === '..')
  && /^[A-Za-z0-9._/-]+$/u.test(value);

export const skillDescriptors = entry => [entry.descriptor, ...(entry.sharedDescriptors ?? [])]
  .sort((left, right) => left.id.localeCompare(right.id));

export function validateSharedSkillDescriptors(skill, shared = []) {
  if (!Array.isArray(shared) || shared.length > 32) return false;
  const ids = new Set([skill?.id]);
  for (const descriptor of shared) {
    const validId = typeof descriptor?.id === 'string' && /^[a-z][a-z0-9-]*$/u.test(descriptor.id);
    const validOwner = typeof descriptor?.owner === 'string'
      && /^github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(descriptor.owner);
    if (!descriptor || !validId || ids.has(descriptor.id) || descriptor.name !== descriptor.id || !validOwner
      || typeof descriptor.description !== 'string' || !descriptor.description.trim()
      || !relativeFile(descriptor.source) || !relativeFile(descriptor.packagePath)
      || descriptor.packagePath !== `skills/${descriptor.id}/portable/SKILL.md`
      || !/^[a-f0-9]{40}$/u.test(descriptor.revision ?? '')
      || !/^sha256:[a-f0-9]{64}$/u.test(descriptor.digest ?? '')) return false;
    ids.add(descriptor.id);
  }
  return true;
}

export function readSharedSkillPin(descriptor) {
  try {
    const path = join(root, 'catalog/portable-skill-pins', descriptor.id + '.json');
    const pin = JSON.parse(UTF8.decode(readBoundedFile(path, 4_096, 'portable skill pin')));
    if (pin?.schema !== 'agentic-os/portable-skill-pin/v1' || pin.id !== descriptor.id
      || pin.repository !== descriptor.owner || pin.path !== descriptor.source
      || pin.revision !== descriptor.revision || pin.sha256 !== descriptor.digest.slice('sha256:'.length)
      || pin.compatibilityPath !== descriptor.packagePath || pin.loadPolicy !== 'on-demand') return null;
    return pin;
  } catch { return null; }
}

export function readPackagedSkill(descriptor) {
  const path = descriptor.packagePath ?? ('skills/' + descriptor.id + '/SKILL.md');
  return readBoundedFile(fileURLToPath(import.meta.resolve('agentic-os/' + path)), maxBytes, 'portable skill');
}

function readPin(id) {
  const pinPath = join(pinRoot, id + '.json');
  const pin = JSON.parse(UTF8.decode(readBoundedFile(pinPath, 4_096, 'portable skill pin', { expectedPath: pinPath })));
  if (pin.schema !== 'agentic-os/portable-skill-pin/v1' || pin.id !== id
    || !/^github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(pin.repository ?? '')
    || !relativeFile(pin.path) || !/^[a-f0-9]{40}$/u.test(pin.revision ?? '')
    || !/^[a-f0-9]{64}$/u.test(pin.sha256 ?? '') || !relativeFile(pin.compatibilityPath)
    || pin.compatibilityPath !== `skills/${id}/portable/SKILL.md` || pin.loadPolicy !== 'on-demand')
    fail(`pin metadata is invalid: ${id}`);
  return pin;
}

function readPins() {
  const names = readdirSync(pinRoot).sort();
  if (!names.length || names.length > 32 || names.some(name => !/^[a-z][a-z0-9-]*\.json$/u.test(name)))
    fail('portable skill pin directory is invalid');
  return names.map(name => readPin(name.slice(0, -'.json'.length)));
}

function renderIndexEntry(pin) {
  return [
    `- \`${pin.id}\` — owner source \`${pin.repository}:${pin.path}\``,
    `  — revision \`${pin.revision}\`; SHA-256 \`${pin.sha256}\`.`,
    `  — local body \`${pin.compatibilityPath}\`, loaded on demand; no fetch or authority.`,
  ].join('\n');
}

function updateSkillIndex(text, pins, write) {
  const starts = text.split(indexStart).length - 1;
  const ends = text.split(indexEnd).length - 1;
  const entry = pins.map(renderIndexEntry).join('\n');
  if (!starts && !ends) {
    if (!write) fail('SKILLS.md is missing the generated portable skill index');
    const anchor = '\n## Specialized Contracts\n';
    if (text.split(anchor).length !== 2 || text.includes('## Portable Skill Index'))
      fail('SKILLS.md has no unambiguous portable skill index insertion point');
    const section = [
      '## Portable Skill Index',
      '',
      'Portable skill metadata appears in default discovery. Load the verified local body only when',
      'selected; shared skill content has no runtime network fetch and grants no authority.',
      '',
      indexStart,
      entry,
      indexEnd,
      '',
    ].join('\n');
    const offset = text.indexOf(anchor);
    return text.slice(0, offset + 1) + section + '\n' + text.slice(offset + 1);
  }
  if (starts !== 1 || ends !== 1) fail('SKILLS.md portable skill index markers are ambiguous');
  const start = text.indexOf(indexStart);
  const end = text.indexOf(indexEnd);
  if (start >= end || text[start + indexStart.length] !== '\n' || text[end - 1] !== '\n')
    fail('SKILLS.md portable skill index markers are malformed');
  const contentStart = start + indexStart.length + 1;
  const actual = text.slice(contentStart, end - 1);
  if (actual === entry) return text;
  if (!write) fail('SKILLS.md portable skill index differs from the exact pin');
  return text.slice(0, contentStart) + entry + '\n' + text.slice(end);
}

function writeAtomically(path, bytes, previous, label, maxFileBytes) {
  const before = existsSync(path) ? lstatSync(path) : null;
  if (before && (!before.isFile() || before.isSymbolicLink())) fail(`${label} must be a regular file`);
  if (before) {
    const current = readBoundedFile(path, maxFileBytes, label, { expectedPath: path });
    if (!current.equals(previous)) fail(`${label} changed during preparation`);
  } else if (previous !== null) fail(`${label} disappeared during preparation`);
  const temporary = join(dirname(path), `.agentic-os-portable-skill-${randomUUID()}.tmp`);
  let created = false;
  try {
    writeFileSync(temporary, bytes, { flag: 'wx', mode: before ? before.mode & 0o777 : 0o644 });
    created = true;
    if (before) {
      const current = lstatSync(path);
      if (!current.isFile() || current.isSymbolicLink() || current.dev !== before.dev || current.ino !== before.ino)
        fail(`${label} identity changed before replace`);
      if (!readBoundedFile(path, maxFileBytes, label, { expectedPath: path }).equals(previous))
        fail(`${label} changed before replace`);
    } else if (existsSync(path)) fail(`${label} appeared before replace`);
    renameSync(temporary, path);
  } finally { if (created && existsSync(temporary)) rmSync(temporary); }
}

function prepareSkillIndex(pins, write) {
  const previous = readBoundedFile(indexPath, maxIndexBytes, 'skill index', { expectedPath: indexPath });
  const text = UTF8.decode(previous);
  const updated = Buffer.from(updateSkillIndex(text, pins, write), 'utf8');
  if (updated.length > maxIndexBytes) fail('SKILLS.md exceeds the portable skill index budget');
  return { previous, updated };
}

function assertPinsUnchanged(pins) {
  if (JSON.stringify(readPins()) !== JSON.stringify(pins)) fail('portable skill pins changed during generation');
}

function sourceBytes(pin, sourceRoot) {
  if (!isAbsolute(sourceRoot)) fail('--source-root must be absolute');
  const checkout = realpathSync(sourceRoot);
  const top = realpathSync(git(checkout, ['rev-parse', '--show-toplevel']).trim());
  if (top !== checkout) fail('source root must be the owner checkout root');
  const remote = git(top, ['config', '--get', 'remote.origin.url']).trim()
    .replace(/^git@github\.com:/u, 'github.com/').replace(/^https:\/\/github\.com\//u, 'github.com/')
    .replace(/\.git$/u, '').toLowerCase();
  if (remote !== pin.repository.toLowerCase()) fail('source checkout owner differs from the pin');
  if (git(top, ['rev-parse', '--verify', pin.revision + '^{commit}']).trim() !== pin.revision)
    fail('pinned owner revision is unavailable');
  const entry = git(top, ['ls-tree', '--format=%(objectmode) %(objecttype)', pin.revision, '--', pin.path]).trim();
  if (entry !== '100644 blob') fail('pinned source must be a regular Markdown blob');
  const bytes = git(top, ['show', pin.revision + ':' + pin.path], true);
  if (bytes.length > maxBytes || digest(bytes) !== pin.sha256) fail('pinned owner bytes differ from the recorded digest');
  return bytes;
}

function prepareProjection(pin, bytes, write) {
  const output = resolve(root, pin.compatibilityPath);
  const outputParent = dirname(output);
  if (!relativeFile(pin.compatibilityPath) || relative(root, output).startsWith('..')) fail('projection path escapes the package');
  if (!existsSync(outputParent)) {
    if (!write) fail('projection parent directory is missing');
    mkdirSync(outputParent, { recursive: true });
  }
  const parent = realpathSync(outputParent);
  if (parent !== outputParent || parent !== root && !parent.startsWith(root + '/'))
    fail('projection parent escapes the package or uses a symlink');
  let previous = null;
  if (existsSync(output)) {
    const stat = lstatSync(output);
    if (!stat.isFile() || stat.isSymbolicLink()) fail('projection must be a regular file');
    previous = readBoundedFile(output, maxBytes, 'portable skill projection', { expectedPath: output });
  }
  if (!write && (!previous || digest(previous) !== pin.sha256 || bytes && !previous.equals(bytes)))
    fail('projection differs from the exact pinned source');
  return { output, previous };
}

export function runPortableSkillProjection(args = process.argv.slice(2)) {
  const write = args.includes('--write');
  const check = args.includes('--check');
  const sourceArg = args.find(arg => arg.startsWith('--source-root='));
  if (args.some(arg => !['--write', '--check'].includes(arg) && !arg.startsWith('--source-root='))
    || write === check || sourceArg && args.filter(arg => arg.startsWith('--source-root=')).length !== 1
    || write && !sourceArg) fail('usage: node scripts/project-portable-skill.mjs --check | --write --source-root=<owner-checkout>');
  const pins = readPins(), ids = pins.map(pin => pin.id).join(', ');
  if (!sourceArg) {
    for (const pin of pins) prepareProjection(pin, null, false);
    prepareSkillIndex(pins, false);
    process.stdout.write(`Verified offline: ${ids}. Portable skill index verified.\n`);
    return;
  }
  // Read and check every pinned source before the first write.
  const sources = pins.map(pin => sourceBytes(pin, sourceArg.slice('--source-root='.length)));
  const projections = pins.map((pin, index) => prepareProjection(pin, sources[index], write));
  const index = prepareSkillIndex(pins, write);
  if (write) {
    projections.forEach((projection, at) => {
      assertPinsUnchanged(pins);
      writeAtomically(projection.output, sources[at], projection.previous, 'portable skill projection', maxBytes);
    });
    assertPinsUnchanged(pins);
    if (!index.updated.equals(index.previous))
      writeAtomically(indexPath, index.updated, index.previous, 'skill index', maxIndexBytes);
  }
  process.stdout.write(`${write ? 'Generated' : 'Verified'} from exact pinned revisions: ${ids}.\n`);
}
