import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBoundedFile } from '../src/catalog-input.mjs';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const pinPath = join(root, 'catalog/portable-skill-pins/code-review.json');
const maxBytes = 8_191;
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

function readPin() {
  const pin = JSON.parse(UTF8.decode(readBoundedFile(pinPath, 4_096, 'portable skill pin', { expectedPath: pinPath })));
  if (pin.schema !== 'agentic-os/portable-skill-pin/v1' || pin.id !== 'code-review'
    || !/^github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(pin.repository ?? '')
    || !relativeFile(pin.path) || !/^[a-f0-9]{40}$/u.test(pin.revision ?? '')
    || !/^[a-f0-9]{64}$/u.test(pin.sha256 ?? '') || !relativeFile(pin.compatibilityPath)
    || pin.compatibilityPath !== 'skills/code-review/portable/SKILL.md' || pin.loadPolicy !== 'on-demand')
    fail('pin metadata is invalid');
  return pin;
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

function project({ pin, bytes, write }) {
  const output = resolve(root, pin.compatibilityPath);
  const outputParent = dirname(output);
  if (!relativeFile(pin.compatibilityPath) || relative(root, output).startsWith('..')) fail('projection path escapes the package');
  if (write) mkdirSync(outputParent, { recursive: true });
  const parent = realpathSync(outputParent);
  if (parent !== root && !parent.startsWith(root + '/')) fail('projection parent escapes the package');
  if (existsSync(output)) {
    const stat = lstatSync(output);
    if (!stat.isFile() || stat.isSymbolicLink()) fail('projection must be a regular file');
  }
  if (write) writeFileSync(output, bytes, { mode: 0o644 });
  else {
    const current = readBoundedFile(output, maxBytes, 'portable skill projection', { expectedPath: output });
    if (digest(current) !== pin.sha256 || !current.equals(bytes)) fail('projection differs from the exact pinned source');
  }
}

export function runPortableSkillProjection(args = process.argv.slice(2)) {
  const write = args.includes('--write');
  const check = args.includes('--check');
  const sourceArg = args.find(arg => arg.startsWith('--source-root='));
  if (args.some(arg => !['--write', '--check'].includes(arg) && !arg.startsWith('--source-root='))
    || write === check || sourceArg && args.filter(arg => arg.startsWith('--source-root=')).length !== 1
    || write && !sourceArg) fail('usage: node scripts/project-portable-skill.mjs --check | --write --source-root=<owner-checkout>');
  const pin = readPin();
  if (!sourceArg) {
    const output = join(root, pin.compatibilityPath);
    const bytes = readBoundedFile(output, maxBytes, 'portable skill projection', { expectedPath: output });
    if (digest(bytes) !== pin.sha256) fail('projection differs from its recorded digest');
    process.stdout.write('Verified pinned code-review projection offline.\n');
    return;
  }
  const bytes = sourceBytes(pin, sourceArg.slice('--source-root='.length));
  project({ pin, bytes, write });
  process.stdout.write((write ? 'Generated' : 'Verified') + ' code-review projection from the exact pinned owner revision.\n');
}
