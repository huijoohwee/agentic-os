import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ownerAssets, referenceAsset, selectEnrolledReferences, serialize, sources } from './check-owner-reuse.mjs';

const oid = /^[a-f0-9]{40}$/u;
const git = (root, args) => execFileSync('git', ['--no-replace-objects', ...args], {
  cwd: root, encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
  env: { ...process.env, GIT_NO_LAZY_FETCH: '0' },
}).trimEnd();
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const read = (root, rev, path) => execFileSync('git', ['--no-replace-objects', 'show', `${rev}:${path}`], {
  cwd: root, timeout: 120_000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_NO_LAZY_FETCH: '0' },
});
const gitBlob = bytes => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

// Fleet reuse requires every Gateway pin in this repository to name one revision, and the packaged document
// manifest records the exact preset bytes. All three records move in the same commit as the preset projection.
const presetPin = 'catalog/prompt-preset-source.json', documentIndex = 'DOCUMENTS.md';
const documentManifest = 'runtime/agents/MIGRATION-DOCS.json';
export function planPresetPins(pinText, indexText, manifestText, owner, path, revision, bytes) {
  const pin = JSON.parse(pinText);
  if (pin.compatibilityPath !== path) return {};
  const once = (text, from, to) => {
    if (text.split(from).length !== 2) throw Error(`Expected one linked pin: ${from}`);
    return text.replace(from, () => to);
  };
  const link = value => `[gateway]: https://${pin.repository}/blob/${value}/`;
  if (pin.repository !== `github.com/huijoohwee/${owner}` || !oid.test(pin.revision) || !oid.test(revision))
    throw Error('Invalid preset pin');
  if (JSON.parse(manifestText).files.find(entry => entry.destination === path)?.sha256 !== pin.sha256)
    throw Error('Document manifest differs from the preset pin');
  return {
    [presetPin]: Buffer.from(once(once(pinText, pin.revision, revision), pin.sha256, digest(bytes))),
    [documentIndex]: Buffer.from(once(indexText, link(pin.revision), link(revision))),
    [documentManifest]: Buffer.from(once(manifestText, pin.sha256, digest(bytes))),
  };
}

// Advance the publisher repository's own declared projections in the same tree.
export function planLocalProjections(workspace, root, previous, next) {
  const manifest = '.agentic-os/owner-projections.json';
  const records = JSON.parse(read(root, 'HEAD', manifest));
  const writes = {};
  let changed = false;
  for (const [path, row] of Object.entries(records)) {
    if (!row.pin || previous.pins[row.owner] === next.pins[row.owner]) continue;
    const pin = next.pins[row.owner];
    const before = previous.assets.find(a => a[0] === row.owner && a[1] === row.source);
    const after = next.assets.find(a => a[0] === row.owner && a[1] === row.source);
    if (!oid.test(pin ?? '') || row.pin !== previous.pins[row.owner] || !before || !after
      || !/^[\w./-]+$/u.test(path) || path.split('/').includes('..')
      || !/^100(?:644|755) blob /u.test(git(root, ['ls-tree', 'HEAD', '--', path])))
      throw Error(`Invalid local projection: ${path}`);
    const local = read(root, 'HEAD', path);
    const bytes = read(join(workspace, row.owner), pin, row.source);
    if (gitBlob(local) !== before[2] || gitBlob(bytes) !== after[2]) throw Error(`Projection blob mismatch: ${path}`);
    if (!local.equals(bytes)) {
      writes[path] = bytes;
      if (git(root, ['ls-tree', 'HEAD', '--', presetPin])) Object.assign(writes, planPresetPins(
        ...[presetPin, documentIndex, documentManifest].map(file => read(root, 'HEAD', file).toString()), row.owner, path, pin, bytes));
    }
    records[path] = { ...row, pin };
    changed = true;
  }
  if (changed) writes[manifest] = Buffer.from(JSON.stringify(records, null, 2) + '\n');
  return writes;
}

// Consumers use these files, but the catalog does not track them as copies. A change moves the pin, so the next
// refresh catches up with a consumer that already uses a newer owner revision.
const pinOnly = {
  'agentic-gateway': /^references\/(?:index|pin)\.json$/u,
  'agentic-geo': /^(?:src|data)\//u,
};
// Sheets copies this repository's own command list and revision into this file, so only a version update changes
// it. Letting it move the pin would make each version update start the next one.
const fromThisRepository = { 'agentic-sheets': /^sheets\/invocation-catalog\.json$/u };
export const movesOwnerPin = (owner, path) => !fromThisRepository[owner]?.test(path)
  && ((sources[owner].test(path) && !/\.(?:test|spec)\./u.test(path)) || Boolean(pinOnly[owner]?.test(path)));

// Only advance enrolled owner inputs. Unchanged owners retain their existing pins.
export function refreshOwnerCatalog(workspace, policy, targets) {
  const pins = { ...policy.pins }, changed = [];
  for (const [owner, target] of Object.entries(targets)) {
    if (!Object.hasOwn(sources, owner) || !oid.test(target) || !oid.test(pins[owner] ?? ''))
      throw Error('Expected an enrolled owner and exact revision');
    const root = join(workspace, owner), prior = pins[owner];
    if (git(root, ['rev-parse', 'refs/remotes/origin/main']) !== target)
      throw Error(`Protected owner moved: ${owner}`);
    git(root, ['merge-base', '--is-ancestor', prior, target]);
    if (prior === target) continue;
    const paths = git(root, ['diff', '--no-renames', '--name-only', '-z', prior, target]).split('\0').filter(Boolean);
    if (!paths.some(path => movesOwnerPin(owner, path))) continue;
    pins[owner] = target;
    changed.push(owner);
  }
  if (!changed.length) return { changed, policy };
  const split = policy.assets.length - policy.references.length;
  const oldReferences = policy.assets.slice(split);
  if (split < 0 || oldReferences.some((row, i) => row[0] !== policy.references[i].owner || row[1] !== policy.references[i].path))
    throw Error('Catalog reference rows do not match the enrolled inventory');
  const assets = [];
  for (const owner of Object.keys(sources)) {
    if (changed.includes(owner)) assets.push(...ownerAssets(join(workspace, owner), owner, pins[owner]));
    else assets.push(...policy.assets.slice(0, split).filter(row => row[0] === owner));
  }
  let references = oldReferences;
  if (changed.includes('agentic-gateway')) {
    const root = join(workspace, 'agentic-gateway'), rev = pins['agentic-gateway'];
    const index = read(root, rev, 'references/index.json');
    const pin = JSON.parse(read(root, rev, 'references/pin.json'));
    if (digest(index) !== pin.indexDigest) throw Error('Gateway index digest mismatch');
    const selected = selectEnrolledReferences(JSON.parse(index).entries, policy.references);
    references = selected.map(ref => referenceAsset(join(workspace, ref.owner), ref, pins[ref.owner]));
  }
  return { changed, policy: { ...policy, pins, assets: [...assets, ...references] } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [workspace, targetsFile, output] = process.argv.slice(2);
  if (!workspace || !targetsFile || !output) throw Error('Usage: refresh-owner-catalog <workspace> <targets.json> <output>');
  const policy = JSON.parse(readFileSync(new URL('../catalog/owner-reuse.json', import.meta.url)));
  const result = refreshOwnerCatalog(resolve(workspace), policy, JSON.parse(readFileSync(targetsFile)));
  if (result.changed.length) writeFileSync(output, serialize(result.policy));
  console.log(JSON.stringify({ changed: result.changed }));
}
