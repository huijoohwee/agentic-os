import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { validCompositionSourceLock, compositionRepositories } from '../bin/composition-source-lock.mjs';
import { remoteRepositoryIdentity } from '../src/github-rest.mjs';

export const MAX_RELEASE_BEHIND = 128;
const lockPath = 'catalog/composition-source-lock.json';
const oid = /^[a-f0-9]{40}$/u;
const git = (root, args) => execFileSync('git', ['--no-optional-locks', '--no-replace-objects', ...args], {
  cwd: root, encoding: 'utf8', timeout: 2500, maxBuffer: 500_000, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' },
}).trimEnd();

function protectedHead(root, owner) {
  const url = git(root, ['remote', 'get-url', 'origin']);
  if (realpathSync(git(root, ['rev-parse', '--show-toplevel'])) !== realpathSync(root)
      || remoteRepositoryIdentity(url)?.repository.toLowerCase() !== owner) throw Error('owner checkout mismatch');
  const head = git(root, ['rev-parse', '--verify', 'refs/remotes/origin/main^{commit}']);
  if (!oid.test(head)) throw Error('missing protected head');
  return head;
}

function distance(root, pin, head) {
  if (!oid.test(pin)) throw Error('invalid pin');
  if (pin === head) return 0;
  if (git(root, ['rev-parse', '--is-shallow-repository']) !== 'false') throw Error('incomplete history');
  const counts = git(root, ['rev-list', '--left-right', '--count', pin + '...' + head]).split(/\s+/u);
  if (counts.length !== 2 || counts[0] !== '0' || !/^\d+$/u.test(counts[1])
      || !Number.isSafeInteger(Number(counts[1]))) throw Error('pin is outside protected history');
  return Number(counts[1]);
}

function treeEntries(root, ref, paths) {
  return new Map(git(root, ['--literal-pathspecs', 'ls-tree', '-z', ref, '--', ...paths]).split('\0').filter(Boolean).map(row => {
    const [entry, path] = row.split('\t');
    return [path, entry];
  }));
}

// One history walk per owner revision. All reads bind immutable objects behind a single observed tip.
export function auditPinAge(pins, rootFor) {
  const heads = new Map(), counts = new Map(), stale = [];
  for (const {owner, revision, capability, path, sources, tree, blobs} of pins) {
    const identity = {capability, owner, revision, path};
    try {
      if (!heads.has(owner)) {
        const root = rootFor(owner);
        heads.set(owner, {root, ownerHead: protectedHead(root, owner)});
      }
      const {root, ownerHead} = heads.get(owner), key = owner + '@' + revision;
      if (!counts.has(key)) counts.set(key, distance(root, revision, ownerHead));
      const commitsBehind = counts.get(key);
      if (tree && git(root, ['rev-parse', revision + '^{tree}']) !== tree) throw Error('locked tree mismatch');
      if (!commitsBehind && !blobs) continue;
      const pinned = treeEntries(root, revision, sources);
      if (sources.some(source => !/^100(?:644|755) blob [a-f0-9]{40}$/u.test(pinned.get(source))
          || blobs && pinned.get(source).split(' ')[2] !== blobs[source])) throw Error('locked source mismatch');
      if (!commitsBehind) continue;
      const current = treeEntries(root, ownerHead, sources);
      const changedSources = sources.filter(source => current.get(source) !== pinned.get(source));
      stale.push({...identity, source: sources.length === 1 ? sources[0] : sources, ownerHead, commitsBehind, changedSources});
    } catch (error) {
      throw Error('pin-age: ' + owner + ' ' + path + ' @ ' + revision + ': ' + error.message.split('\n')[0]);
    }
  }
  for (const [owner, {root, ownerHead}] of heads) {
    if (protectedHead(root, owner) !== ownerHead) throw Error('pin-age: protected head moved for ' + owner);
  }
  return stale;
}

export function compositionPins(repository, read) {
  const owners = compositionRepositories();
  if (repository !== 'github.com/' + owners['agentic-os']) return [];
  const lock = JSON.parse(read(lockPath));
  if (!validCompositionSourceLock(lock) || lock.repository !== owners['agentic-os'])
    throw Error('pin-age: invalid ' + lockPath);
  return Object.entries(lock.owners).map(([name, entry]) => {
    if (entry.repository !== owners[name]) throw Error('pin-age: composition owner mismatch for ' + name);
    const blobs = Object.fromEntries(Object.values(lock.artifacts).filter(row => row.owner === name)
      .map(row => [row.path, row.blob]));
    return {capability: 'composition-source-lock', owner: 'github.com/' + entry.repository,
      revision: entry.revision, tree: entry.tree, path: lockPath, sources: Object.keys(blobs), blobs};
  });
}

export function requireReleasePins(stale) {
  const refused = stale.filter(row => row.changedSources.length || row.commitsBehind > MAX_RELEASE_BEHIND);
  if (refused.length) throw Error('pin-age: release refused (maximum ' + MAX_RELEASE_BEHIND + ' commits behind)\n'
    + refused.map(row => row.owner + ' ' + row.path + ' @ ' + row.revision + ': ' + row.commitsBehind
      + ' behind ' + row.ownerHead + (row.changedSources.length ? ', changed ' + row.changedSources.join(', ') : '')).join('\n'));
}
