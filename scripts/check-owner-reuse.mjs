// Compare committed trees. Historical citations and pinned projections are bounded to their audited path.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { checkChangedDesignStyles, verifyEmbeddedCss } from '../lib/design-token-overrides.mjs';
import { checkSharedOwnerBindings } from './check-fleet-reuse.mjs';
import { checkSignInOwnership } from '../lib/sign-in-ownership.mjs';

const policyFile = new URL('../catalog/owner-reuse.json', import.meta.url);
const readPolicy = () => JSON.parse(readFileSync(policyFile));
const designMatrix = JSON.parse(readFileSync(new URL('../catalog/design-consumer-matrix.json', import.meta.url)));
const fleetOwnership = JSON.parse(readFileSync(new URL('../catalog/fleet-ownership.json', import.meta.url)));
const oid = /^[a-f\d]{40}$/;
const bound = 16 * 1024 * 1024;
const git = (cwd, args) => execFileSync('git', ['--no-replace-objects', ...args],
  { cwd, encoding: 'utf8', maxBuffer: bound, timeout: 60000,
    env: { ...process.env, GIT_NO_LAZY_FETCH: process.env.AOS_CATALOG_BUILD === '1' ? '0' : '1' } });
export const sources = {
  'agentic-gateway': /^(?:(?:resolver|references|provider-profiles|presets)\.mjs|(?:transfer|connectors)\/[^/]+\.(?:mjs|json|py)|catalog\/PROMPT-PRESETS\.md)$/,
  'agentic-design-system': /^(?:site\/(?:[^/]+\.(?:js|mjs|css|json)|(?:tokens|vendor)\/[^/]+\.(?:json|css))|packages\/react-[^/]+\/src\/.+\.tsx?)$/,
  'agentic-sheets': /^sheets\/[^/]+\.(?:mjs|css|json)$/,
  'agentic-base': /^(?:src\/.*\.mjs|packages\/views-react\/src\/.+\.(?:ts|tsx|mjs))$/,
  'agentic-geo': /^src\/(?:core|views|directory-view|svg-view)\.mjs$/,
};
// Generated copies whose manifest seals every file to one exact source revision. Their owner files change only
// when the source repository is published again, so they can trail the enrolled pin.
const sealedMirrors = {
  huijoohwee: [
    { directory: 'content/agentic-commerce-os', manifest: 'commerce-content-mirror.json',
      schema: 'commerce.local-first-content-mirror/v1', repository: 'github.com/huijoohwee/agentic-commerce-os',
      identity: ({ manifestDigest, ...body }, digest) => ({ repository: body.repository, revision: body.sourceRevision,
        valid: oid.test(body.sourceTree) && digest(JSON.stringify(body)) === manifestDigest }) },
    // This release publishes the Gateway reference index, so only its index page may cite owner sources directly.
    { directory: 'content/agentic-gateway', manifest: 'release.json', referenceIndex: 'index.html',
      schema: 'agentic-gateway/static-pages-release/v1', repository: 'huijoohwee/agentic-gateway',
      identity: body => ({ ...body.source, valid: body.basePath === '/agentic-gateway/' && body.fileCount === body.files?.length }) },
  ],
};
function tree(cwd, rev) {
  const rows = new Map();
  for (const record of git(cwd, ['ls-tree', '-rz', rev]).split('\0')) {
    if (!record) continue;
    const split = record.indexOf('\t'), [mode, kind, hash] = record.slice(0, split).split(' ');
    if (kind === 'blob') rows.set(record.slice(split + 1), { hash, mode });
  }
  return rows;
}
const regular = entry => ['100644', '100755'].includes(entry?.mode);
// Return the files of an intact seal. A missing, extra, irregular or altered file breaks the whole seal.
function sealedFiles(mirror, candidate, blob) {
  const prefix = mirror.directory + '/', manifestPath = prefix + mirror.manifest;
  const present = [...candidate.keys()].filter(path => path.startsWith(prefix));
  if (!present.length) return new Set();
  if (!regular(candidate.get(manifestPath))) throw Error('missing manifest');
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  const body = JSON.parse(blob(manifestPath)), source = mirror.identity(body, digest);
  if (body.schema !== mirror.schema || source.repository !== mirror.repository || !oid.test(source.revision)
    || !Array.isArray(body.files) || !source.valid) throw Error('invalid manifest identity or digest');
  const files = new Map(body.files.map(row => [prefix + row.path, row]));
  if (files.size !== body.files.length || files.has(manifestPath) || present.length !== files.size + 1
    || present.some(path => path !== manifestPath && !files.has(path))) throw Error('inventory differs from its manifest');
  for (const [path, row] of files) {
    if (!regular(candidate.get(path)) || blob(path).length !== row.bytes || digest(blob(path)) !== row.sha256)
      throw Error('altered file ' + path);
  }
  return new Set(files.keys());
}
const read = (root, rev, path) => git(root, ['show', rev + ':' + path]);
export function selectEnrolledReferences(index, enrolled) {
  const seen = new Set();
  return enrolled.map(({ id, owner, path }) => {
    const match = index.find(entry => entry.id === id && entry.owner === owner && entry.path === path);
    if (!match || seen.has(id)) throw Error('Missing or duplicate enrolled reference: ' + id);
    seen.add(id);
    return match;
  });
}
// Gateway records can cite a historical revision. Projections use the owner's
// enrolled pin, while retaining the cited blob for historical copy detection.
export function referenceAsset(root, {owner, path, revision, digest}, pin) {
  git(root, ['merge-base', '--is-ancestor', revision, 'refs/remotes/origin/main']);
  if (createHash('sha256').update(read(root, revision, path)).digest('hex') !== digest) throw Error('Invalid Gateway body: ' + path);
  if (pin) git(root, ['merge-base', '--is-ancestor', pin, 'refs/remotes/origin/main']);
  const cited = git(root, ['rev-parse', revision + ':' + path]).trim();
  const current = pin ? git(root, ['rev-parse', pin + ':' + path]).trim() : cited;
  return [owner, path, current, ...(cited === current ? [] : [cited])];
}
export function ownerAssets(root, owner, rev) {
  const select = sources[owner];
  if (!select || !oid.test(rev)) throw Error('Unknown owner or revision');
  const files = tree(root, rev);
  const paths = [...files.keys()].filter(path => select.test(path) && regular(files.get(path)) && !/\.(?:test|spec)\./.test(path)).sort();
  if (!paths.length) return [];
  const history = git(root, ['log', '--format=', '--raw', '--no-abbrev', '--no-renames', rev, '--', ...paths]);
  const versions = new Map(paths.map(path => [path, new Set([files.get(path).hash])]));
  for (const line of history.split('\n')) {
    const match = /^:\d+ 100(?:644|755) [a-f\d]{40} ([a-f\d]{40}) [AMT]\t(.+)$/.exec(line);
    if (match && versions.has(match[2])) versions.get(match[2]).add(match[1]);
  }
  return [...versions].map(([path, hashes]) => [owner, path, files.get(path).hash, ...[...hashes].filter(hash => hash !== files.get(path).hash).sort()]);
}
export function catalog(workspace, {pins, baselines, independentPackages, references}) {
  const gateway = join(workspace, 'agentic-gateway'), revision = pins['agentic-gateway'];
  const index = read(gateway, revision, 'references/index.json');
  if (createHash('sha256').update(index).digest('hex') !== JSON.parse(read(gateway, revision, 'references/pin.json')).indexDigest) throw Error('Gateway index digest mismatch');
  const refs = selectEnrolledReferences(JSON.parse(index).entries, references);
  const assets = [];
  for (const owner of Object.keys(sources)) {
    const root = join(workspace, owner), rev = pins[owner];
    git(root, ['merge-base', '--is-ancestor', rev, 'refs/remotes/origin/main']);
    assets.push(...ownerAssets(root, owner, rev));
  }
  for (const ref of refs) assets.push(referenceAsset(join(workspace, ref.owner), ref, pins[ref.owner]));
  return { baselines, independentPackages, pins, references: refs.map(({id, owner, path}) => ({id, owner, path})), assets };
}
export function serialize(policy) {
  return JSON.stringify({baselines: policy.baselines, independentPackages: policy.independentPackages, pins: policy.pins, references: policy.references}, null, 2).slice(0, -2) +
    ',\n  "assets": [\n' + policy.assets.map(row => '    ' + JSON.stringify(row)).join(',\n') + '\n  ]\n}\n';
}
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function directReferences(root, rev, repo, policy, paths) {
  // Gateway describes the owner index. An owner can cite its own published sources.
  const refs = policy.references.filter(ref => ref.owner !== repo);
  if (!refs.length) return new Map();
  const pattern = refs.map(({owner, path}) => escape(owner) + '([/@:]((blob|raw|tree)/)?[[:alnum:]_.-]+)?[/:]' + escape(path)).join('|');
  if (paths && !paths.length) return new Map();
  if (paths?.length > 128) {
    const counts = new Map();
    for (let i = 0; i < paths.length; i += 128) for (const [k,v] of directReferences(root, rev, repo, policy, paths.slice(i,i+128))) counts.set(k,v);
    return counts;
  }
  const result = spawnSync('git', ['--no-replace-objects','--literal-pathspecs','grep','-IzoE',pattern,rev,'--',...(paths ?? [])], {cwd:root,encoding:'utf8',maxBuffer:bound,timeout:60000});
  if (result.error || ![0,1].includes(result.status)) throw result.error ?? Error(result.stderr);
  const counts = new Map();
  for (const match of result.stdout.matchAll(/([^\0]+)\0([^\n]+)\n/g)) {
    const path = match[1].slice(rev.length + 1);
    if (repo === 'agentic-gateway' && /^references\/(README\.md|index\.json|owners\.json)$/.test(path)) continue;
    const key = path + '\0' + match[2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
function packageOwner(name) {
  return Object.keys(sources).find(owner => name === owner || name.startsWith('@' + owner + '/'));
}
function overridden(settings) {
  return Object.entries(settings ?? {}).some(([key, value]) => Object.keys(sources).some(owner =>
    key.split('/').includes(owner) || key === '@' + owner || key.startsWith('@' + owner + '/') || key.startsWith(owner + '@')) ||
    (typeof value === 'object' && value !== null && overridden(value)));
}
function checkPackages(root, revision, files, errors) {
  const locks = new Map();
  function locked(path) {
    if (!locks.has(path)) locks.set(path, JSON.parse(read(root, revision, path)).packages);
    return locks.get(path);
  }
  for (const [path, entry] of files) {
    if (basename(path) !== 'package.json') continue;
    if (!regular(entry)) { errors.push(path + ': package manifest must be a file'); continue; }
    const pkg = JSON.parse(read(root, revision, path));
    if (overridden(pkg.overrides) || overridden(pkg.resolutions)) errors.push(path + ': owner package override');
    for (const section of ['dependencies','devDependencies','optionalDependencies']) {
      for (const [name, spec] of Object.entries(pkg[section] ?? {})) {
        const owner = packageOwner(name);
        if (!owner && Object.keys(sources).some(id => spec.startsWith('npm:' + id + '@') || spec.startsWith('npm:@' + id + '/'))) {
          errors.push(path + ': use the owner package name for ' + name);
        }
        if (!owner) continue;
        const pin = spec.match(/[#/]([a-f\d]{40})$/)?.[1], identity = 'huijoohwee/' + owner;
        const archive = 'https://codeload.github.com/' + identity + '/tar.gz/' + pin;
        let dir = dirname(path), lock;
        while (true) {
          const candidate = join(dir, 'package-lock.json');
          if (files.has(candidate)) { lock = locked(candidate); break; }
          if (dir === '.') break;
          dir = dirname(dir);
        }
        const context = path.slice(dir === '.' ? 0 : dir.length + 1, -'package.json'.length).replace(/\/$/, '');
        let install = context, resolved;
        while (true) {
          resolved = lock?.[join(install, 'node_modules', name)];
          if (resolved || !install) break;
          install = dirname(install);
          if (install === '.') install = '';
        }
        if (!pin || ![archive, 'github:' + identity + '#' + pin].includes(spec) ||
          lock?.[context]?.[section]?.[name] !== spec || ![archive, ...['ssh://git@','https://'].map(protocol =>
            'git+' + protocol + 'github.com/' + identity + '.git#' + pin)].includes(resolved?.resolved) ||
          !/^sha512-[A-Za-z0-9+/]{86}==$/.test(resolved?.integrity ?? '')) errors.push(path + ': expected locked ' + owner + ' package for ' + name);
      }
    }
  }
}
function recordPin(byOwner, owner, sha, surface, repo) {
  if (!owner || owner === repo || !oid.test(sha ?? '')) return;
  const normalized = owner.toLowerCase();
  if (!byOwner.has(normalized)) byOwner.set(normalized, new Map());
  const shas = byOwner.get(normalized);
  if (!shas.has(sha)) shas.set(sha, new Set());
  shas.get(sha).add(surface);
}
function extractRevisionJsonPins(node, byOwner, surface, repo) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return;
  for (const [key, val] of Object.entries(node)) {
    if (typeof val === 'string' && oid.test(val)) recordPin(byOwner, key.replace(/^huijoohwee\//u, ''), val, `${surface}#${key}`, repo);
    else if (val && typeof val === 'object' && !Array.isArray(val)) {
      const direct = val.revision ?? val.pin ?? val.sha ?? val.ref;
      if (typeof direct === 'string' && oid.test(direct)) recordPin(byOwner, key.replace(/^huijoohwee\//u, ''), direct, `${surface}#${key}`, repo);
      else extractRevisionJsonPins(val, byOwner, `${surface}#${key}`, repo);
    }
  }
}
export function collectOwnerPinMap(root, revision, files = tree(root, revision), repo = '') {
  const byOwner = new Map();
  for (const [path, entry] of files) {
    if (!regular(entry)) continue;
    if (basename(path) === 'package.json') {
      let pkg;
      try { pkg = JSON.parse(read(root, revision, path)); } catch { continue; }
      for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
        for (const [name, spec] of Object.entries(pkg?.[section] ?? {})) {
          if (typeof spec !== 'string') continue;
          const m = spec.match(/huijoohwee\/([A-Za-z0-9._-]+?)(?:\.git)?(?:#|\/tar\.gz\/)([a-f\d]{40})$/u);
          const owner = m?.[1] ?? packageOwner(name);
          const sha = m?.[2] ?? spec.match(/[#/]([a-f\d]{40})$/u)?.[1];
          if (owner && sha) recordPin(byOwner, owner, sha, `${path}#${name}`, repo);
        }
      }
    } else if (/^\.github\/workflows\/[^/]+\.ya?ml$/u.test(path)) {
      const text = read(root, revision, path);
      for (const m of text.matchAll(/huijoohwee\/([A-Za-z0-9._-]+?)(?:\.git|\/[^\s@'"]*)?(?:@|#|\/tar\.gz\/|\/archive\/)([a-f\d]{40})\b/gu)) {
        recordPin(byOwner, m[1], m[2], path, repo);
      }
      for (const m of text.matchAll(/(?:DOC_SYNC_OS_REVISION\s*:\s*|--aos-revision(?:=|\s+))['"]?([a-f\d]{40})['"]?/gu)) {
        recordPin(byOwner, 'agentic-os', m[1], path, repo);
      }
    } else if (path === 'scripts/owner-revisions.json' || path === '.agentic-os/owner-revisions.json') {
      try { extractRevisionJsonPins(JSON.parse(read(root, revision, path)), byOwner, path, repo); } catch { /* malformed json caught elsewhere */ }
    } else if (path === 'docs/runtime-readiness-contract.md') {
      const text = read(root, revision, path);
      for (const m of text.matchAll(/huijoohwee\/([A-Za-z0-9._-]+?)(?:\.git|\/[^\s'"`)]*)?(?:@|#|\/tar\.gz\/)([a-f\d]{40})\b/gu)) {
        recordPin(byOwner, m[1], m[2], path, repo);
      }
      for (const m of text.matchAll(/repository:\s*['"]?(?:(?:https?:\/\/)?github\.com\/)?huijoohwee\/([A-Za-z0-9._-]+?)(?:\.git)?['"]?\s*\n\s*(?:ref|revision|pin|sha):\s*['"]?([a-f\d]{40})['"]?/gu)) {
        recordPin(byOwner, m[1], m[2], path, repo);
      }
    }
  }
  return byOwner;
}
export function checkOwnerPinCoherence(root, revision, files = tree(root, revision), repo = '') {
  const byOwner = collectOwnerPinMap(root, revision, files, repo), discrepancies = [], errors = [];
  for (const [owner, shas] of [...byOwner.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (shas.size <= 1) continue;
    const surfaces = Object.fromEntries([...shas.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([sha, set]) => [sha, [...set].sort()]));
    const detail = Object.entries(surfaces).map(([sha, list]) => `${sha.slice(0, 10)} (${list.join(', ')})`).join(' vs ');
    discrepancies.push({ owner, shas: Object.keys(surfaces), surfaces });
    errors.push(`owner-pin-coherence: ${owner} has split intra-repo pins: ${detail}`);
  }
  return { byOwner, discrepancies, errors };
}
function hasCommit(root, sha) {
  if (!oid.test(sha ?? '') || /^0+$/.test(sha)) return false;
  return spawnSync('git', ['--no-replace-objects', 'cat-file', '-e', `${sha}^{commit}`], { cwd: root, timeout: 10000 }).status === 0;
}
function githubEventProtectedBase(root, env = process.env) {
  if (!env?.GITHUB_EVENT_PATH) return null;
  try {
    const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
    const raw = env.GITHUB_EVENT_NAME === 'pull_request' ? event.pull_request?.base?.sha
      : env.GITHUB_EVENT_NAME === 'merge_group' ? event.merge_group?.base_sha
        : env.GITHUB_EVENT_NAME === 'push' ? event.before : env.GITHUB_SHA;
    const candidate = oid.test(raw ?? '') && !/^0+$/.test(raw) ? raw : env.GITHUB_SHA;
    return hasCommit(root, candidate) ? candidate : null;
  } catch { return null; }
}
function remoteOriginMain(root) {
  const res = spawnSync('git', ['--no-replace-objects', 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main^{commit}'],
    { cwd: root, encoding: 'utf8', timeout: 10000 });
  const sha = res.status === 0 ? res.stdout.trim() : '';
  return oid.test(sha) ? sha : null;
}
function resolveCoherenceBase(root, baseline, options = {}) {
  if (options.coherenceBase && hasCommit(root, options.coherenceBase)) return options.coherenceBase;
  return githubEventProtectedBase(root, options.env) ?? remoteOriginMain(root) ?? baseline;
}
export function audit(root, repo, baseline, revision, policy = readPolicy(), options = {}) {
  if (![baseline, revision].every(value => oid.test(value))) throw Error('Expected full Git commit IDs');
  if (policy.baselines && createHash('sha256').update(repo + '@' + baseline).digest('hex') !== policy.baselines[repo]) {
    throw Error('Unknown repository or unapproved consumer baseline');
  }
  const previous = tree(root, baseline), candidate = tree(root, revision), errors = [];
  if (options.sharedOwnerGate) {
    const repository = 'github.com/huijoohwee/' + repo;
    const base = resolveCoherenceBase(root, baseline, options);
    try {
      checkChangedDesignStyles({repository, root, revision, base, ownerAssets: policy.assets,
        git: (cwd, args) => Buffer.from(git(cwd, args))});
      const independent = policy.independentPackages?.[repo] ?? [];
      if (independent.length && !Object.hasOwn(policy.baselines ?? {}, repo)) throw Error('unregistered independent consumer');
      checkSharedOwnerBindings({root, repository, revision, independent});
    } catch (error) {
      errors.push('shared-owner-gate: ' + error.message);
    }
  }
  const byHash = new Map();
  for (const [owner,path,...hashes] of policy.assets) for (const hash of hashes) {
    if (!byHash.has(hash)) byHash.set(hash, new Set());
    byHash.get(hash).add(owner + '/' + path);
  }
  const embedded = designMatrix.consumers.find(row => row.repository === 'github.com/huijoohwee/' + repo);
  const embeddedRule = embedded?.embeddedProjection, embeddedFiles = new Set(), blobs = new Map();
  const blob = path => {
    if (!blobs.has(path)) blobs.set(path, execFileSync('git', ['--no-replace-objects', 'show', revision + ':' + path],
      {cwd:root, maxBuffer:bound, timeout:60000}));
    return blobs.get(path);
  };
  if (embeddedRule) {
    for (const path of previous.keys()) {
      if (path.startsWith(embeddedRule.directory + '/') && !candidate.has(path))
        errors.push(path + ': registered embedded owner artifact was removed');
    }
    for (const [path, file] of candidate) {
      if (!path.startsWith(embeddedRule.directory + '/') || previous.get(path)?.hash === file.hash) continue;
      try {
        const manifestPath = embeddedRule.directory + '/' + embeddedRule.manifest;
        const name = path === manifestPath
          ? embeddedRule.directory + '/' + JSON.parse(blob(manifestPath)).files[0].path : path;
        if (!regular(file) || !verifyEmbeddedCss(name, embedded, blob)) throw Error('invalid embedded owner artifact ' + path);
        embeddedFiles.add(path);
      } catch (error) { errors.push(path + ': ' + error.message); }
    }
  }
  const sealed = new Set(), referenceIndexes = new Set();
  for (const mirror of Object.hasOwn(sealedMirrors, repo) ? sealedMirrors[repo] : []) {
    try {
      const files = sealedFiles(mirror, candidate, blob), index = mirror.directory + '/' + mirror.referenceIndex;
      for (const path of files) sealed.add(path);
      if (files.has(index)) referenceIndexes.add(index);
    } catch (error) { errors.push(mirror.directory + ': broken mirror seal: ' + error.message); }
  }
  const manifest = '.agentic-os/owner-projections.json', enrolled = new Set();
  if (candidate.has(manifest)) {
    if (!regular(candidate.get(manifest))) throw Error('Invalid owner projection manifest');
    const records = JSON.parse(read(root, revision, manifest));
    for (const [path, {owner, source, pin}] of Object.entries(records)) {
      if (embeddedFiles.has(path)) continue;
      const asset = policy.assets.find(row => row[0] === owner && row[1] === source);
      const file = candidate.get(path);
      // An enrolled local source and its projection can advance together in one commit.
      const local = owner === repo && pin === undefined;
      const localSource = local ? candidate.get(source) : null;
      const matchesSource = local
        ? source !== path && regular(localSource) && file?.hash === localSource.hash
        : pin === policy.pins[owner] && file?.hash === asset?.[2];
      if (!asset || !regular(file) || !matchesSource) {
        errors.push(path + ': projection does not match its pinned owner bytes');
      } else enrolled.add(path);
    }
  }
  // A consumer's copy is an enrolled asset too. The recorded owner changing its source is not copying that consumer.
  const ownSources = new Map((options.fleet ?? fleetOwnership).responsibilities
    .filter(row => row.owner === 'github.com/huijoohwee/' + repo)
    .map(row => [row.source, new Set((row.reuse ?? []).filter(use => use.projection)
      .map(use => use.consumer.split('/').at(-1) + '/' + use.projection))]));
  let copies = 0;
  for (const [path, current] of candidate) {
    if (embeddedFiles.has(path)) continue;
    const before = previous.get(path), now = byHash.get(current.hash), was = byHash.get(before?.hash);
    if (now?.has(repo + '/' + path) || was?.has(repo + '/' + path)) continue;
    const declared = ownSources.get(path);
    if (declared?.size && regular(current) && [...(now ?? []), ...(was ?? [])].every(key => declared.has(key))) continue;
    if (now) copies++;
    if (enrolled.has(path)) continue;
    // The seal explains an older version, never unknown bytes: the file must still be an exact owner version.
    if (now && sealed.has(path)) continue;
    if (current.hash === before?.hash && current.mode === before?.mode) continue;
    if (now || was) {
      if (!regular(current) || !now || !was || ![...now].some(key => was.has(key))) {
        errors.push(path + ': reuse the owner package or refresh an enrolled projection from ' + [...(was ?? now)][0]);
      }
    }
  }
  const changed = baseline === revision ? undefined : [...candidate.keys()].filter(path => previous.get(path)?.hash !== candidate.get(path).hash);
  const existing = directReferences(root, baseline, repo, policy, changed);
  const current = baseline === revision ? existing : directReferences(root, revision, repo, policy, changed);
  for (const [key, count] of current) if (count > (existing.get(key) ?? 0) && !referenceIndexes.has(key.split('\0')[0])) errors.push(key.replace('\0', ': ') + ' must resolve through Gateway references');
  checkPackages(root, revision, candidate, errors);
  const coherenceBase = resolveCoherenceBase(root, baseline, options);
  const coherenceFiles = coherenceBase === baseline ? previous : (coherenceBase === revision ? candidate : tree(root, coherenceBase));
  const beforeCoherence = checkOwnerPinCoherence(root, coherenceBase, coherenceFiles, repo);
  errors.push(...checkSignInOwnership({ root, repo, base: coherenceBase, revision }));
  const afterCoherence = coherenceBase === revision ? beforeCoherence : checkOwnerPinCoherence(root, revision, candidate, repo);
  for (let i = 0; i < afterCoherence.discrepancies.length; i += 1) {
    const { owner, shas } = afterCoherence.discrepancies[i];
    const priorShas = new Set(beforeCoherence.byOwner.get(owner)?.keys() ?? []);
    if (options.strictCoherence === true || shas.length > priorShas.size || shas.some(sha => !priorShas.has(sha))) {
      errors.push(afterCoherence.errors[i]);
    }
  }
  return { repo, baseline, revision, files: candidate.size, projections: copies, referenceScope: changed ? 'changed files' : 'full tree', directReferences: [...current.values()].reduce((a,b) => a+b, 0), pinDiscrepancies: afterCoherence.discrepancies, errors };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {values} = parseArgs({options:{...Object.fromEntries(['build','root','repo','base','revision'].map(key => [key,{type:'string'}])), coherence:{type:'boolean'}}});
  if (values.build) writeFileSync(policyFile, serialize(catalog(values.build, readPolicy())));
  else {
    const result = audit(values.root ?? '.', values.repo, values.base, values.revision, readPolicy(), {
      strictCoherence: values.coherence === true, sharedOwnerGate: true });
    console.log(JSON.stringify(result));
    if (result.errors.length) process.exitCode = 1;
  }
}
