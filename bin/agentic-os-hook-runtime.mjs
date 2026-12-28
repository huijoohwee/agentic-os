/** Immutable, package-bound hook runtimes stored inside one clone's Git common directory. */
import { createHash } from 'node:crypto';
import {
  closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, readdirSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { commonDir, headSha, observeGit, observeGitLines, repoRoot } from '../src/git.mjs';
import { loadRepositoryTrust } from '../src/git-repository.mjs';
import { verifiedRegistryPin } from './composition-pin.mjs';
import {
  assertPathIdentity, assertPrivateDirectoryIdentity, pathIdentity, privateDirectoryIdentity,
  writePrivateFileExclusive,
} from '../src/file-integrity.mjs';
const RUNTIME_SCHEMA = 'agentic-os/hook-runtime/v1';
const MANIFEST_NAME = 'runtime-manifest.json';
const MAX_RUNTIME_BYTES = 500_000;
const MAX_FILE_BYTES = MAX_RUNTIME_BYTES;
const MAX_MANIFEST_BYTES = 64 * 1024;
// Includes exact 13-file closure from 89acc7a; every prior runtime stays explicitly pinned.
const TRUSTED_PRIOR_RUNTIME_IDS = new Set([
  'v1-760ae7a9d3272e00d59b3254229d2c0010046740524bcb4e3a462e08b8b278c8',
  'v1-d62b55457b7eccf5a852344e87e7f4fde0abdfe7f982a4813f2bc0c5c207d115',
  'v1-61b0c08ae5a26367e69ec157e182819fbde328fee570a5cf59f11b1be72fad5f',
  'v1-c394f856ab85653a4a3e249d2950f44b0b412697139fbbfcd38178b439646a20',
  'v1-02a77b09afda286eb7cbaffeffbd0aa994c7d3cfd5568f62107c489a9c33d171',
  'v1-6e0b4e4edd9aef62f7b39fa33c00ea6982db28a6410dd7b9f04792e406a1ce58',
  'v1-ad7769d4d30007c8655b057a27deb45a435add2b6f7db2a11fe58bc0f1573f67',
  'v1-600df80fd4249a209f3e910751c850d554f2533789673d1ec0060886540c8a67',
  'v1-72c53bdaa971f1a0f321f1d296ab789839c52392f49b91dfbb2f36bd3504c4dc',
  'v1-61b0ab53442406622d7c863978dc37e5612353c6ee7293588beb62a5150522a8',
  'v1-971e58be7867813ac7ebf7ca9aa3761990b87ca909dde0c0212044d67b7a577b',
  'v1-c154ec30b0471e98ba26f61583b1c12063b80c355d366f61d63695a12f4be5e9',
  'v1-5be6d0e5b7015be246c11d42cfc370d3ef765133abd51db05c41f6cfe61dba47',
  'v1-a505e3f34931575a51caea44c5e389f7a9ea4f5daa8bb82c78de6865b47f250c',
  'v1-476a09269ed108519c62404759f97b563745a32b1d200f73185af063eab3aeeb',
  'v1-be7454052f5609e1a80f6a55574d934b3fbf2379aff59d9b1a216da044dd3b68',
  'v1-2be4a5d995408a4367167e0ee2d978726d02a64b13d009d3144e0acc4ce8c258',
  'v1-0bae8f8aaeb216ae461c8015cec00b17c508ae3a32c9ff7d55b4f574b25acec3',
  'v1-c738e450c02b8e6ea7cc322e41db9f79ebb9bca15de10545e2a2364973428bd0',
  'v1-aeca6cdae21159346f98bbf744ae7a2b51d95b9040b048bb0cc64b40ea994c72',
  'v1-3feb0c450d39fe8b492c953c1809c622ae9e455505ab3557a44c855b02506913',
  'v1-d6b4113a4c70756dfba87441fce13d03c62f4198be3e2e1c37ce4d809f86b7c1',
  'v1-9e6ebefda47219dfe8742a3918f8135ad5d16b572683c96c028c355141e63eeb',
  'v1-9eebc670a00c5682e090b633d7b722b7ce691b70a30fac1e9b89f459956ff05e',
  'v1-fc777f603d3a2296f1ffb7a3bdf0c0b20328a029472bdcdb5ce4ab010f82ddb9',
  'v1-5f1e4d74fa3240abf013190ac0866aca8f83f39b9c24d4b0d8d36de646bf7c8e',
  'v1-3aed266667bd19ead3fd4b20f0efdc23d240b58bb01701871ef3f1869e3f80f0',
  'v1-6f4c654528cb71df9f1c5ce26f6aef75aad8c6c1e988f6c86cc6b4d6268c48d9',
  'v1-1302dff132ff5ecac9f6ea9362c6d7425f60529086f58814dbd3fd958d37d7eb',
  'v1-c163b6a6e47c0e1a9622e95b8b8cbdb0bb7d4c97b35f64de638636a2b5fdd625',
  'v1-77e860a083ef2c6d33c633dc601d4b2fed3ab839ba4e16d7b0875f6abc3e5b6b',
  'v1-2429dbcbc40e4ed76819c0e8c0358aadfc08ee7f7a49d4642b326d1d6c28b0fd',
  'v1-186e587d30bb0daf6927cdc1e0b528c7102e4bf9538f6a25e7a0de64c3205753',
  'v1-c9b1a5145b4253d1ad57ce901b40526d7c57cb7f4b02556953a3be2e1617f79d',
  'v1-f02f83febf4448eb30b353acd06ec2274fb9ab7253eb537285fd6fb17af0dee5',
  'v1-40628b45b7fd1f33546dcf6e41bb4869614db132a4a42a4ac85f1625122ba51c','v1-fc400b918a251d063e794f477cc5202e0fbdbb5017969ca904ae9b867ee1c9b8',
  'v1-8a6a780ec45fd2c082bfeb7f9c4d03dd088c03bec29c0989eae4fc2bbc89c7e1', 'v1-5c9e1df231a5133bdcba5cf0af0ffaf24aa51e8f0f5705e496a5c0299959271c', // source 12a7
  'v1-7955e465f8ea0a23e179272df4ddadfd70ccb3baf0e2cd0893678e4943d2d171', // source 1c7c446
  'v1-5394680b1c7070717e9c79c1aeb59bcb4f2b458a66d71f15c10304d451179f02', // source b2966d8
  'v1-d5962b7c388091bc7a1bfae3ba66524a193fb5e2b98df230da9c8261de9126c8', 'v1-a7b50a5c2f3357a7d98af03d3fdf59bda5235b2b73aedf8850600367580a2bb5', 'v1-90024bdd810bf9dd31c7e6d0b0c35a09fde934786caf5c8c18193a4defac9e51', // sources 6815d87, ca562fc, c6d73af
  'v1-dfc1920539e891b01d939f7f6ecd1f9bd81efb84cac3e674c2f66ee3b299587f', // source 88804fe
  'v1-41a5e0cd0e16b1568d3359e4e3fc63cb9e2a455c18c628319147d60e16a34e7d', // source 45f94e5
]);
const LEGACY_HOOK_SETS = Object.freeze([
  Object.freeze({
    'pre-commit': '124028d56aa2921cf5ff427d2c0b84d661d0214f3acee33f2c1ae5947017984e',
    'pre-push': '7c4a8dc0aec2bd13f7cde285b8a8636fa4f24c2ac8eb284d0efef24e6ebc9463',
  }),
]);
const FILES = Object.freeze([
  Object.freeze({ path: 'bin/agentic-os-git-read.mjs', mode: 0o644,
    sha256: '5cf1e74a091b18ad5cf3b65a7ffbe5a686422b078585435e2bf0b09d4350e5c2' }),
  Object.freeze({ path: '.githooks/pre-commit', mode: 0o755,
    sha256: '5765f7d3d259e2b11f443c4b68a42d1184e2034e2458fb3451c73f7281337542' }),
  Object.freeze({ path: '.githooks/pre-push', mode: 0o755,
    sha256: '4e0d3796876b900f9d54750e2c537220bf26b15877aaede0096d0dc0838c5af7' }),
  Object.freeze({ path: 'src/guard-main.mjs', mode: 0o755,
    sha256: '13440d9feb921f34d0fa97db4851e818f35404691f6029ed764ec44422304235' }),
  Object.freeze({ path: 'src/git.mjs', mode: 0o644,
    sha256: '055c51e4bb5e030f8a232a3c05c3c0481c04b8e6200e3e3653296cbc46140497' }),
  Object.freeze({ path: 'src/quarantine.mjs', mode: 0o644,
    sha256: '87d949cccfd3429f3618b7b03654abdd2b731e99cfd652ec42310c4e574d0978' }),
  Object.freeze({ path: 'src/git-repository.mjs', mode: 0o644,
    sha256: '22c44e2cf51aeea25d7ad37ec72f2db35bb11432ecd7b41b145b655b038bbb2d' }),
  Object.freeze({ path: 'src/catalog-input.mjs', mode: 0o644,
    sha256: '89276893b78148da2b67e88902ab22f6b4908a723dc4bb7ff038fe6174100219' }),
  Object.freeze({ path: 'src/file-integrity.mjs', mode: 0o644,
    sha256: 'a91e2a858a2bedb26bd1e0067b83c9b7c8a9fc8debda0813eb6096920ab6d38a' }),
  Object.freeze({ path: 'src/governance.mjs', mode: 0o644,
    sha256: '88157d74b61336d6386e4bd13ecceaa899a055b85092667e67e5908a7e94b9e5' }),
  Object.freeze({ path: 'src/lane-id.mjs', mode: 0o644,
    sha256: '766765984aeb4645f84fa1d2790ed2134ff3f2cb33c2888b80655c86eab6e5d7' }),
  Object.freeze({ path: 'src/git-tracked.mjs', mode: 0o644,
    sha256: '66dc35b3e382133f19e6f3b2462a489ebb060d024fe5594b7ed7064147c64a1d' }),
  Object.freeze({ path: 'bin/agentic-os-filter-compare.mjs', mode: 0o644,
    sha256: 'bdaa8cf30f9a9585662fd0cd4734e275011706f1d3795b69016f691418499f09' }),
]);
export const REQUIRED_HOOKS = Object.freeze(FILES
  .filter((file) => file.path.startsWith('.githooks/'))
  .map(({ path, sha256 }) => Object.freeze({ path, sha256 })));
/** Any runtime entry means this clone passed or partially entered managed setup before. */
export function hasHookRuntimeState(cwd) {
  const path = join(commonDir(repoRoot(cwd)), 'agentic-os', 'hook-runtimes');
  const metadata = lstatSync(path, { throwIfNoEntry: false });
  if (!metadata) return false;
  if (!metadata.isDirectory() || metadata.isSymbolicLink()) return true;
  try { return readdirSync(path).length > 0; } catch { return true; }
}
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
function blocked(message, cause) {
  return Object.assign(new Error(message, cause ? { cause } : undefined), {
    reason: 'blocked-hook-runtime-integrity',
  });
}
function sameNames(actual, expected) {
  const sorted = [...expected].sort();
  return actual.length === sorted.length && actual.every((name, index) => name === sorted[index]);
}
function regularFile(path, maxBytes, label, beforeRead = null) {
  const flags = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0);
  let descriptor;
  try {
    const expected = pathIdentity(path, label);
    if (expected.kind !== 'file') throw new Error(`${label} must be a regular file`);
    descriptor = openSync(path, flags);
    const before = fstatSync(descriptor, { bigint: true });
    if (!before.isFile() || before.dev !== expected.dev || before.ino !== expected.ino)
      throw new Error(`${label} pathname changed before inspection`);
    if (before.size > BigInt(maxBytes)) throw new Error(`${label} byte budget exceeded`);
    beforeRead?.({ path, descriptor });
    const buffer = Buffer.alloc(maxBytes + 1);
    let offset = 0;
    while (offset < buffer.byteLength) {
      const count = readSync(descriptor, buffer, offset, buffer.byteLength - offset, null);
      if (count === 0) break;
      offset += count;
    }
    if (offset > maxBytes) throw new Error(`${label} byte budget exceeded`);
    const after = fstatSync(descriptor, { bigint: true });
    if (before.dev !== after.dev || before.ino !== after.ino || after.size !== BigInt(offset)
      || before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs)
      throw new Error(`${label} changed during inspection`);
    assertPathIdentity(expected, label);
    return { bytes: Buffer.from(buffer.subarray(0, offset)), mode: Number(after.mode & 0o777n),
      nlink: Number(after.nlink) };
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}
function identity(files) {
  return { schema: RUNTIME_SCHEMA,
    files: files.map(({ path, mode, sha256 }) => ({ path, mode, sha256 })) };
}
function manifestFor(files) {
  const value = identity(files);
  const runtimeId = `v1-${digest(Buffer.from(JSON.stringify(value)))}`;
  const manifest = { schema: value.schema, runtimeId, files: value.files };
  return { runtimeId, manifest,
    manifestBytes: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`) };
}
export function packagedHookRuntime(sourceRoot) {
  let sourceIdentity;
  try {
    sourceIdentity = pathIdentity(sourceRoot, 'packaged runtime root');
    if (sourceIdentity.kind !== 'directory') throw new Error('not a directory');
  } catch (error) { throw blocked(`packaged runtime root is unsafe: ${error.message}`, error); }
  const files = FILES.map((spec) => {
    let snapshot;
    try {
      snapshot = regularFile(join(sourceRoot, spec.path), MAX_FILE_BYTES,
        `packaged runtime ${spec.path}`);
    } catch (error) {
      throw blocked(`packaged runtime ${spec.path} is unsafe: ${error.message}`, error);
    }
    if (snapshot.mode !== spec.mode) {
      throw blocked(`packaged runtime ${spec.path} mode is ${snapshot.mode.toString(8)}; `
        + `expected ${spec.mode.toString(8)}`);
    }
    const actualDigest = digest(snapshot.bytes);
    if (spec.sha256 !== actualDigest)
      throw blocked(`packaged runtime ${spec.path} does not match its release-pinned digest`);
    return { ...spec, bytes: snapshot.bytes };
  });
  const described = manifestFor(files);
  const aggregateBytes = files.reduce((total, file) => total + file.bytes.length, 0)
    + described.manifestBytes.length;
  if (aggregateBytes > MAX_RUNTIME_BYTES)
    throw blocked(`packaged hook runtime exceeds ${MAX_RUNTIME_BYTES} aggregate bytes`);
  assertPathIdentity(sourceIdentity, 'packaged runtime root');
  return { files, aggregateBytes, ...described };
}
/** Select one content-addressed runtime from the exact invoked package closure. */
export function describeHookRuntime(cwd, { sourceRoot }) {
  const root = repoRoot(cwd);
  const snapshot = packagedHookRuntime(sourceRoot);
  const managedRoot = join(commonDir(root), 'agentic-os', 'hook-runtimes');
  const path = join(managedRoot, snapshot.runtimeId);
  return { ...snapshot, managedRoot, path, hooksPath: join(path, '.githooks'), root, sourceRoot };
}

function directoryHas(path, names) {
  try {
    const identity = pathIdentity(path, 'hook directory');
    if (identity.kind !== 'directory') return false;
    const actual = readdirSync(path).sort();
    assertPathIdentity(identity, 'hook directory');
    return sameNames(actual, names);
  } catch { return false; }
}
function privateDirectoryHas(path, names) {
  try {
    const identity = privateDirectoryIdentity(path, 'managed hook runtime directory');
    if (!identity) return false;
    const actual = readdirSync(path).sort();
    assertPrivateDirectoryIdentity(identity, 'managed hook runtime directory');
    return sameNames(actual, names);
  } catch { return false; }
}
function layoutOk(runtime, rootIdentity) {
  try { assertPrivateDirectoryIdentity(rootIdentity, 'managed hook runtime root'); } catch { return false; }
  const exact = privateDirectoryHas(runtime.path, ['.githooks', 'bin', MANIFEST_NAME, 'src'])
    && privateDirectoryHas(join(runtime.path, '.githooks'), ['pre-commit', 'pre-push'])
    && privateDirectoryHas(join(runtime.path, 'bin'), runtime.files
      .filter((file) => file.path.startsWith('bin/')).map((file) => basename(file.path)))
    && privateDirectoryHas(join(runtime.path, 'src'), runtime.files
      .filter((file) => file.path.startsWith('src/')).map((file) => basename(file.path)));
  try { assertPrivateDirectoryIdentity(rootIdentity, 'managed hook runtime root'); } catch { return false; }
  return exact;
}
const findingKey = (path) => path.startsWith('.githooks/')
  ? `hook.${basename(path)}` : `hook-runtime.${path}`;
function inspectFile(runtime, expected, rootIdentity, beforeFileInspection) {
  try {
    assertPrivateDirectoryIdentity(rootIdentity, 'managed hook runtime root');
    const actual = regularFile(join(runtime.path, expected.path), MAX_FILE_BYTES,
      `runtime ${expected.path}`, beforeFileInspection);
    assertPrivateDirectoryIdentity(rootIdentity, 'managed hook runtime root');
    const actualDigest = digest(actual.bytes);
    return {
      key: findingKey(expected.path),
      value: `${expected.sha256} mode ${expected.mode.toString(8)}`,
      actual: `${actualDigest} mode ${actual.mode.toString(8)} links ${actual.nlink}`,
      ok: actualDigest === expected.sha256 && actual.mode === expected.mode && actual.nlink === 1,
      why: 'the managed hook runtime must retain exact package-bound bytes and mode',
    };
  } catch (error) {
    return { key: findingKey(expected.path),
      value: `${expected.sha256} mode ${expected.mode.toString(8)}`,
      actual: `invalid: ${error.code ?? error.message}`, ok: false,
      why: 'the managed hook runtime must contain a bounded regular file' };
  }
}

/** Verify the complete executable dependency closure, manifest, and layout. */
export function inspectHookRuntime(runtime, { beforeFileInspection = null } = {}) {
  let rootIdentity = null;
  try { rootIdentity = privateDirectoryIdentity(runtime.path, 'managed hook runtime root'); } catch {}
  const entries = runtime.files.map((file) => inspectFile(
    runtime, file, rootIdentity, beforeFileInspection));
  try {
    assertPrivateDirectoryIdentity(rootIdentity, 'managed hook runtime root');
    const actual = regularFile(join(runtime.path, MANIFEST_NAME), MAX_MANIFEST_BYTES,
      'runtime manifest');
    assertPrivateDirectoryIdentity(rootIdentity, 'managed hook runtime root');
    entries.push({ key: 'hook-runtime.manifest',
      value: `${digest(runtime.manifestBytes)} mode 600`,
      actual: `${digest(actual.bytes)} mode ${actual.mode.toString(8)} links ${actual.nlink}`,
      ok: actual.bytes.equals(runtime.manifestBytes) && actual.mode === 0o600 && actual.nlink === 1,
      why: 'the manifest binds the complete executable dependency closure' });
  } catch (error) {
    entries.push({ key: 'hook-runtime.manifest', value: 'exact regular manifest mode 600',
      actual: `invalid: ${error.code ?? error.message}`, ok: false,
      why: 'the manifest binds the complete executable dependency closure' });
  }
  const exactLayout = layoutOk(runtime, rootIdentity);
  entries.push({ key: 'hook-runtime.layout', value: 'exact closed runtime layout',
    actual: exactLayout ? 'exact' : 'missing, extra, or unsafe entry', ok: exactLayout,
    why: 'unmanifested runtime entries cannot participate in hook execution' });
  return entries;
}
export function assertHookRuntime(runtime) {
  const failed = inspectHookRuntime(runtime).filter((entry) => !entry.ok);
  if (failed.length > 0)
    throw blocked(`managed hook runtime integrity failed: ${failed.map((entry) => entry.key).join(', ')}`);
}

function parseManifest(runtimePath) {
  let rootIdentity;
  try { rootIdentity = privateDirectoryIdentity(runtimePath, 'managed hook runtime root'); }
  catch (error) { throw blocked(error.message, error); }
  let snapshot;
  try {
    snapshot = regularFile(join(runtimePath, MANIFEST_NAME), MAX_MANIFEST_BYTES,
      'managed runtime manifest');
  } catch (error) {
    throw blocked(error.message, error);
  }
  if (snapshot.mode !== 0o600 || snapshot.nlink !== 1)
    throw blocked('managed runtime manifest mode or link count is invalid');
  try { assertPrivateDirectoryIdentity(rootIdentity, 'managed hook runtime root'); }
  catch (error) { throw blocked(error.message, error); }
  const text = snapshot.bytes.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(snapshot.bytes))
    throw blocked('managed runtime manifest must be UTF-8');
  let manifest;
  try { manifest = JSON.parse(text); } catch { throw blocked('managed runtime manifest must be JSON'); }
  const keys = manifest && typeof manifest === 'object' && !Array.isArray(manifest)
    ? Object.keys(manifest).sort() : [];
  if (!sameNames(keys, ['files', 'runtimeId', 'schema'])
    || manifest.schema !== RUNTIME_SCHEMA
    || typeof manifest.runtimeId !== 'string'
    || !/^v1-[0-9a-f]{64}$/u.test(manifest.runtimeId)
    || !Array.isArray(manifest.files) || manifest.files.length > FILES.length) {
    throw blocked('managed runtime manifest contract is invalid');
  }
  const layout = manifest.files.length === FILES.length - 1
    ? FILES.filter(file => file.path !== 'bin/agentic-os-git-read.mjs') : FILES;
  const expected = new Map(layout.map((file) => [file.path, file.mode]));
  const files = manifest.files.map((file) => {
    const fileKeys = file && typeof file === 'object' && !Array.isArray(file)
      ? Object.keys(file).sort() : [];
    if (!sameNames(fileKeys, ['mode', 'path', 'sha256'])
      || expected.get(file.path) !== file.mode
      || typeof file.sha256 !== 'string' || !/^[0-9a-f]{64}$/u.test(file.sha256)) {
      throw blocked('managed runtime file manifest is invalid');
    }
    return { path: file.path, mode: file.mode, sha256: file.sha256 };
  });
  if (new Set(files.map((file) => file.path)).size !== expected.size)
    throw blocked('managed runtime file manifest contains duplicates');
  const calculated = manifestFor(files);
  if (calculated.runtimeId !== manifest.runtimeId || basename(runtimePath) !== manifest.runtimeId
    || !snapshot.bytes.equals(calculated.manifestBytes)) {
    throw blocked('managed runtime identity does not match its path or manifest');
  }
  return { files, runtimeId: manifest.runtimeId, manifest,
    manifestBytes: calculated.manifestBytes, managedRoot: dirname(runtimePath),
    path: runtimePath, hooksPath: join(runtimePath, '.githooks') };
}

/** Authenticate a previous managed runtime before changing core.hooksPath away from it. */
function retainedReleaseMatches(prior, selected) {
  if (!selected.root) return false;
  const root = selected.root, trust = loadRepositoryTrust(root, { required: false });
  const tip = trust && headSha(trust.canonical.remoteRef, root);
  if (!tip || tip !== headSha(trust.canonical.localRef, root)) return false;
  const self = selected.sourceRoot === root;
  const path = self ? 'bin/agentic-os-hook-runtime.mjs' : 'package-lock.json';
  const revisions = observeGitLines(['rev-list', '--first-parent', '--max-count=16', tip, '--', path], { cwd: root });
  for (const revision of revisions) {
    if (self) {
      if (prior.files.length === FILES.length && prior.files.every(file => {
        const entry = observeGit(['ls-tree', revision, '--', file.path], { cwd: root });
        if (!entry.startsWith('100' + file.mode.toString(8) + ' blob ')) return false;
        const bytes = observeGit(['show', revision + ':' + file.path], { cwd: root, binary: true, maxBuffer: MAX_FILE_BYTES });
        return digest(bytes) === file.sha256;
      })) return true;
    } else {
      const at = name => JSON.parse(observeGit(['show', revision + ':' + name], { cwd: root, maxBuffer: 5_000_000 }));
      try { if (verifiedRegistryPin(at('package.json'), at('package-lock.json')).hookRuntime === prior.runtimeId) return true; }
      catch { /* A missing, invalid or uncached release cannot authenticate this runtime. */ }
    }
  }
  return false;
}

export function assertPriorManagedRuntime(hooksPath, selectedRuntime) {
  if (basename(hooksPath) !== '.githooks' || dirname(dirname(hooksPath)) !== selectedRuntime.managedRoot)
    return false;
  const prior = parseManifest(dirname(hooksPath));
  if (prior.runtimeId !== selectedRuntime.runtimeId
    && !TRUSTED_PRIOR_RUNTIME_IDS.has(prior.runtimeId) && !retainedReleaseMatches(prior, selectedRuntime)) {
    throw blocked(`prior managed runtime is not release-pinned: ${prior.runtimeId}`);
  }
  assertHookRuntime(prior);
  return true;
}

/** Recognize one moved clone's stale absolute path without trusting an arbitrary existing path. */
export function isRelocatedManagedRuntime(hooksPath, selectedRuntime) {
  if (basename(hooksPath) !== '.githooks') return false;
  const priorRuntime = dirname(hooksPath);
  const priorManagedRoot = dirname(priorRuntime);
  if (basename(priorRuntime) !== selectedRuntime.runtimeId
    || basename(priorManagedRoot) !== 'hook-runtimes'
    || basename(dirname(priorManagedRoot)) !== 'agentic-os'
    || lstatSync(priorRuntime, { throwIfNoEntry: false })) return false;
  assertHookRuntime(selectedRuntime);
  return true;
}

/** Authenticate the exact legacy self hooks; extra hook-manager entries fail closed. */
export function assertLegacyHookDirectory(path, selectedRuntime, { allowPinnedHistory = false } = {}) {
  const expected = selectedRuntime.files.filter((file) => file.path.startsWith('.githooks/'));
  if (!directoryHas(path, expected.map((file) => basename(file.path))))
    throw blocked(`legacy hook path is not the exact agentic-os hook set: ${path}`);
  const observed = {};
  for (const file of expected) {
    let actual;
    try {
      actual = regularFile(join(path, basename(file.path)), MAX_FILE_BYTES,
        `legacy hook ${basename(file.path)}`);
    } catch (error) { throw blocked(error.message, error); }
    if (actual.mode !== file.mode) throw blocked(`legacy hook mode differs: ${path}`);
    observed[basename(file.path)] = digest(actual.bytes);
  }
  const selected = Object.fromEntries(expected.map((file) => [basename(file.path), file.sha256]));
  const allowed = [selected, ...(allowPinnedHistory ? LEGACY_HOOK_SETS : [])];
  if (!allowed.some((set) => Object.entries(observed).every(([name, value]) => set[name] === value)))
    throw blocked(`legacy hook bytes are not a pinned agentic-os runtime: ${path}`);
}

function ensureDirectory(path, onEffect) {
  let metadata = lstatSync(path, { throwIfNoEntry: false });
  if (!metadata) {
    try {
      mkdirSync(path, { mode: 0o700 }); onEffect?.({ kind: 'directory-created', path });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  try {
    const identity = privateDirectoryIdentity(path, 'managed runtime ancestor');
    if (!identity) throw new Error('missing');
    return identity;
  } catch (error) { throw blocked(`managed runtime ancestor is unsafe: ${path}`, error); }
}
function writeRuntime(runtime, path, rootIdentity) {
  assertPrivateDirectoryIdentity(rootIdentity, 'managed hook runtime root');
  const directories = new Map();
  for (const name of ['.githooks', 'bin', 'src']) {
    assertPrivateDirectoryIdentity(rootIdentity, 'managed hook runtime root');
    const directory = join(path, name); mkdirSync(directory, { mode: 0o700 });
    directories.set(name, privateDirectoryIdentity(directory, `managed runtime ${name}`));
  }
  for (const file of runtime.files) {
    assertPrivateDirectoryIdentity(rootIdentity, 'managed hook runtime root');
    const parent = directories.get(file.path.split('/')[0]);
    assertPrivateDirectoryIdentity(parent, 'managed hook runtime file directory');
    const target = join(path, file.path);
    writePrivateFileExclusive(target, file.bytes, {
      maxBytes: MAX_FILE_BYTES, mode: file.mode, label: `managed runtime ${file.path}`,
    });
    assertPrivateDirectoryIdentity(parent, 'managed hook runtime file directory');
  }
  assertPrivateDirectoryIdentity(rootIdentity, 'managed hook runtime root');
  const manifest = join(path, MANIFEST_NAME);
  writePrivateFileExclusive(manifest, runtime.manifestBytes, {
    maxBytes: MAX_MANIFEST_BYTES, mode: 0o600, label: 'managed runtime manifest',
  });
  assertPrivateDirectoryIdentity(rootIdentity, 'managed hook runtime root');
}

/** Exclusively publish files into a new digest directory, manifest last; partial residue is retained. */
export function installHookRuntime(runtime, {
  onEffect = null, beforeRuntimeCreate = null, beforeWrite = null,
} = {}) {
  const stateRoot = ensureDirectory(dirname(runtime.managedRoot), onEffect);
  const managedRoot = ensureDirectory(runtime.managedRoot, onEffect);
  if (lstatSync(runtime.path, { throwIfNoEntry: false })) {
    assertHookRuntime(runtime);
    assertPrivateDirectoryIdentity(stateRoot, 'managed runtime state root');
    assertPrivateDirectoryIdentity(managedRoot, 'managed runtimes root');
    return false;
  }
  beforeRuntimeCreate?.({ runtime });
  assertPrivateDirectoryIdentity(stateRoot, 'managed runtime state root');
  assertPrivateDirectoryIdentity(managedRoot, 'managed runtimes root');
  try {
    mkdirSync(runtime.path, { mode: 0o700 });
    onEffect?.({ kind: 'directory-created', path: runtime.path });
  } catch (error) {
    if (error.code === 'EEXIST') {
      assertHookRuntime(runtime);
      return false;
    }
    throw error;
  }
  const rootIdentity = privateDirectoryIdentity(runtime.path, 'managed hook runtime root');
  if (!rootIdentity) throw blocked('managed hook runtime root is missing after creation');
  try {
    beforeWrite?.({ runtime });
    assertPrivateDirectoryIdentity(stateRoot, 'managed runtime state root');
    assertPrivateDirectoryIdentity(managedRoot, 'managed runtimes root');
    assertPrivateDirectoryIdentity(rootIdentity, 'managed hook runtime root');
    writeRuntime(runtime, runtime.path, rootIdentity);
    assertHookRuntime(runtime);
    return true;
  } catch (error) {
    throw blocked(`${error.message}; partial digest-named runtime residue retained at ${runtime.path}`,
      error);
  }
}
