/** Exact package/lock pins shared by composition and the read-only drift command. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { readBoundedFile } from '../src/catalog-input.mjs';

/** Verify an immutable registry tarball from a supplied file or npm's local content-addressed cache. */
export function verifiedRegistryPin(manifest, lock, file = null) {
  const sections = ['dependencies', 'devDependencies', 'optionalDependencies'];
  const spec = value => sections.filter(key => Object.hasOwn(value?.[key] ?? {}, 'airvio'));
  const [section] = spec(manifest), version = manifest?.[section]?.airvio;
  const installed = lock?.packages?.['node_modules/airvio'], root = lock?.packages?.[''];
  const exactVersion = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u;
  const parsedVersion = typeof version === 'string' && version.length <= 256 && exactVersion.exec(version);
  if (spec(manifest).length !== 1 || spec(root).length !== 1 || root?.[section]?.airvio !== version
    || !parsedVersion || parsedVersion[1]?.split('.').some(part => /^0\d+$/u.test(part))
    || lock.lockfileVersion !== 3 || installed?.version !== version || installed.link
    || installed.resolved !== `https://registry.npmjs.org/airvio/-/airvio-${version}.tgz`
    || !/^sha512-[A-Za-z0-9+/]{86}==$/u.test(installed.integrity ?? '')) throw new Error('registry version and integrity must match manifest and lock');
  const hash = Buffer.from(installed.integrity.slice(7), 'base64').toString('hex');
  const cache = process.env.npm_config_cache ?? join(homedir(), '.npm');
  const archive = readBoundedFile(file ?? join(cache, '_cacache/content-v2/sha512', hash.slice(0, 2), hash.slice(2, 4), hash.slice(4)),
    8_000_000, 'locked registry archive');
  if ('sha512-' + createHash('sha512').update(archive).digest('base64') !== installed.integrity)
    throw new Error('registry archive differs from lockfile integrity');
  const packed = JSON.parse(execFileSync('tar', ['-xzOf', '-', 'package/package.json'],
    { input: archive, timeout: 5000, maxBuffer: 128_000, encoding: 'utf8' }));
  if (packed.name !== 'airvio' || packed.version !== version || !/^v1-[a-f0-9]{64}$/u.test(packed.hookRuntime ?? ''))
    throw new Error('registry archive package identity or hook runtime is invalid');
  return { format: 'registry', name: packed.name, version, integrity: installed.integrity, hookRuntime: packed.hookRuntime };
}
export function harnessPinFormats(repository) {
  return [
    { name: 'github', prefix: `github:${repository}#`, resolved: `git+ssh://git@github.com/${repository}.git#` },
    { name: 'tarball', prefix: `https://codeload.github.com/${repository}/tar.gz/`,
      resolved: `https://codeload.github.com/${repository}/tar.gz/` },
  ];
}
export function exactAgenticOsPackagePin(source, prefix) {
  let manifest;
  try { manifest = JSON.parse(source); } catch { return null; }
  return exactAgenticOsPinValue(manifest, prefix);
}
function exactAgenticOsPinValue(manifest, prefix) {
  if (typeof prefix !== 'string' || prefix.length === 0
    || !manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return null;
  const pins = ['dependencies', 'devDependencies', 'optionalDependencies']
    .filter(section => manifest[section] && typeof manifest[section] === 'object'
      && Object.hasOwn(manifest[section], 'agentic-os'))
    .map(section => manifest[section]['agentic-os']);
  if (pins.length !== 1 || typeof pins[0] !== 'string' || !pins[0].startsWith(prefix)) return null;
  const revision = pins[0].slice(prefix.length);
  return /^[0-9a-f]{40}$/u.test(revision) ? revision : null;
}
export function parseAgenticOsLockfilePin(source, prefix, resolvedPrefix, expectedPin) {
  let lock;
  try { lock = JSON.parse(source); } catch { return null; }
  const root = lock?.packages?.[''], installed = lock?.packages?.['node_modules/agentic-os'];
  const pin = exactAgenticOsPinValue(root, prefix), integrity = installed?.integrity;
  if (lock?.lockfileVersion !== 3 || lock?.requires !== true || pin === null || pin !== expectedPin
    || installed?.resolved !== `${resolvedPrefix}${pin}` || typeof integrity !== 'string'
    || !/^sha512-[A-Za-z0-9+/]+={0,2}$/u.test(integrity)) return null;
  const encoded = integrity.slice(7), digest = Buffer.from(encoded, 'base64');
  return digest.length === 64 && digest.toString('base64') === encoded
    ? { agenticOsPin: pin, agenticOsIntegrity: integrity } : null;
}
