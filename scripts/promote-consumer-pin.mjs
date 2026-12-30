/** Prepare one consumer pin change using protected upstream evidence. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, relative, isAbsolute, posix } from 'node:path';
import { pathToFileURL } from 'node:url';

const OWNER = 'huijoohwee/agentic-os';
const SHA = /^[a-f0-9]{40}$/u;
const ACTION = /(uses:\s*huijoohwee\/agentic-os\/\.github\/actions\/(?:owner-reuse|fleet-reuse)@)([a-f0-9]{40})(?=[\s#]|$)/gu;
const ARCHIVE = `https://codeload.github.com/${OWNER}/tar.gz/`;
// A consumer keeps its owner revisions in at most one of these files.
const SOURCE_PIN_PATHS = ['scripts/owner-revisions.json', 'owners.json'];
const exactPin = spec => typeof spec === 'string' && (
  [ARCHIVE, `github:${OWNER}#`].map(prefix => spec.startsWith(prefix) && spec.slice(prefix.length)).find(value => SHA.test(value || '')) || null
);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fail = message => { throw new Error(message); };
const gitBlob = bytes => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
const INSTALLED_GUARD = 'node node_modules/agentic-os/bin/installed-dependencies.mjs';

// Point each consumer launch hook at the one owner implementation. Exact aliases
// inherit the target hook, so nested npm launches do not scan twice.
export function reconcileInstalledDependencyHooks(scripts = {}) {
  if (scripts['dev:source:check']?.includes('check-dev-source-consistency')) return scripts;
  const next = { ...scripts };
  for (const [name, value] of Object.entries(scripts)) {
    if (typeof value !== 'string') fail(`Invalid consumer script: ${name}`);
    if (value.includes('installed-dependencies.mjs') && (!name.startsWith('pre') ||
      (value !== INSTALLED_GUARD && !value.startsWith(INSTALLED_GUARD + ' && '))))
      fail(`Conflicting installed dependency hook: ${name}`);
  }
  let entries = Object.keys(scripts).filter(name => /^(?:dev|start|preview)(?::[a-z0-9-]+)?$/u.test(name));
  if (!entries.length) entries = ['check', 'test'].filter(name => typeof scripts[name] === 'string');
  if (!entries.length) entries = ['land', 'end'].filter(name => typeof scripts[name] === 'string');
  for (const name of entries) {
    const alias = /^npm run ([a-z0-9:-]+)$/u.exec(scripts[name])?.[1];
    if (alias && alias !== name && entries.includes(alias)) continue;
    const hook = `pre${name}`, current = scripts[hook];
    if (typeof current === 'string' && current.includes('installed-dependencies.mjs') &&
      current !== INSTALLED_GUARD && !current.startsWith(INSTALLED_GUARD + ' && '))
      fail(`Conflicting installed dependency hook: ${hook}`);
    if (current === INSTALLED_GUARD || current?.startsWith(INSTALLED_GUARD + ' && ')) continue;
    next[hook] = current ? `${INSTALLED_GUARD} && (${current})` : INSTALLED_GUARD;
  }
  return next;
}

// Keep workspace declarations and their lock entries aligned with the root package.
export function reconcileWorkspacePins(lock, changes, readManifest) {
  const writes = new Map();
  for (const [directory, workspace] of Object.entries(lock.packages ?? {})) {
    if (!directory || directory.split('/').includes('node_modules')) continue;
    const matches = [];
    for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      for (const change of changes) {
        const spec = workspace[section]?.[change.name];
        if (spec === undefined) continue;
        if (spec !== change.spec && spec !== change.next) fail(`Unexpected workspace pin: ${directory}/${change.name}`);
        matches.push({ section, change, spec });
      }
    }
    if (!matches.length) continue;
    const file = directory + '/package.json';
    let source = readManifest(file);
    const manifest = JSON.parse(source);
    for (const { section, change, spec } of matches) {
      if (manifest[section]?.[change.name] !== spec) fail(`Workspace manifest and lock disagree: ${file}`);
      if (spec !== change.next) {
        const token = JSON.stringify(spec);
        if (source.split(token).length !== 2) fail(`Ambiguous workspace pin: ${file}`);
        source = source.replace(token, JSON.stringify(change.next));
        workspace[section][change.name] = change.next;
      }
      const nested = lock.packages[`${directory}/node_modules/${change.name}`];
      if (nested) fail(`Nested workspace resolution requires a wider lock update: ${file}/${change.name}`);
    }
    writes.set(file, source);
  }
  return writes;
}

// A profile receipt may also list single owner files, each with its own digest and revision.
function advanceListedAssets(receipt, change, file, { find, digest, previous, prepared, readOwnerBlob, advances }) {
  for (const [key, asset] of Object.entries(receipt)) {
    if (key === 'profile' || !asset?.sourcePath || !asset.sha256 || !asset.registryRevision) continue;
    const local = find(asset.sourcePath)?.[0];
    if (!advances(asset.registryRevision) || (local && asset.sha256 !== 'sha256:' + digest(previous(local))))
      fail(`Listed owner file does not match its prior pin: ${file}/${key}`);
    const next = 'sha256:' + digest(readOwnerBlob(change.name, change.target, asset.sourcePath));
    // Without a registered copy the bytes cannot be refreshed here, so only an unchanged file may advance.
    if (next !== (local ? 'sha256:' + digest(prepared(local)) : asset.sha256))
      fail(`Listed owner file requires native regeneration: ${file}/${key}`);
    asset.sha256 = next;
    asset.registryRevision = change.target;
  }
}

// Consumers record a few profile sizes as plain numbers under their own names. A number can only be stale
// if a token that held it changed, so list what the changed and removed tokens could have supplied.
function profileTokens(bytes) {
  const { schema, tokens } = JSON.parse(bytes);
  const values = new Map(tokens.map(({ cssVar, type, value }) => [cssVar, { type, value }]));
  if (schema !== 'agentic-design-system/shared-ui-profile/v1' || !values.size || values.size !== tokens.length
    || [...values].some(([name, { type, value }]) => ![name, type, value].every(item => typeof item === 'string')))
    throw new Error('Unsupported shared profile');
  return values;
}
function metricsSurvive(metrics, before, after) {
  const recorded = Object.values(metrics ?? {}), next = profileTokens(after);
  if (!recorded.length) return true;
  for (const [name, { type, value }] of profileTokens(before)) {
    if (next.get(name)?.value === value || ['themed-color', 'font-family'].includes(type)) continue;
    if (type === 'reference') return false;
    const held = [...value.matchAll(/(-?\d*\.?\d+)(rem|em)?/gu)].flatMap(([, number, unit]) => unit ? [Number(number), number * 16] : [Number(number)]);
    if (held.some(number => recorded.includes(number))) return false;
  }
  return true;
}

// Advance existing projection receipts using the same verified files as the owner projection.
export function reconcileProjectionReceipts({ projections, changes, files, readReceipt, previous, prepared, readOwnerBlob, isOwnerAncestor }) {
  const writes = new Map();
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  for (const file of files) {
    const text = readReceipt(file), receipt = JSON.parse(text);
    const profile = receipt.profile;
    const source = profile?.projectionPath ?? receipt.path ?? receipt.sourcePath;
    const owner = profile?.owner ?? receipt.owner;
    const change = changes.find(row => owner === `github.com/huijoohwee/${row.name}`);
    if (!change || !source) continue;
    const find = path => Object.entries(projections).find(([, row]) => row.owner === change.name && row.source === path);
    const projection = find(source);
    const paired = file.replace(/\.pin\.json$/u, profile ? '.css' : '.json');
    const local = projection?.[0] ?? paired;
    const revision = profile ? profile.registryRevision : receipt.revision ?? receipt.sourceRevision;
    const hash = profile ? profile.projectionSha256 : receipt.sha256 ?? receipt.sourceSha256;
    const prefix = profile || receipt.sourceSha256 ? 'sha256:' : '';
    if (!projection && receipt.schema !== 'agentic-design-system/consumer-pin/v1') continue;
    const advances = value => value === change.prior
      || (SHA.test(value ?? '') && Boolean(isOwnerAncestor?.(change.name, value, change.target)));
    if (!advances(revision)
      || hash !== prefix + digest(previous(local)))
      fail(`Projection receipt does not match its prior pin: ${file}`);
    if (!projection && digest(prepared(local)) !== digest(readOwnerBlob(change.name, change.target, source)))
      fail(`Projection requires native regeneration: ${file}`);
    if (profile) {
      const next = profile.sourcePath && readOwnerBlob(change.name, change.target, profile.sourcePath);
      if (!next || profile.sourceSha256 !== prefix + digest(next)) {
        let refreshed = false;
        try {
          const before = readOwnerBlob(change.name, revision, profile.sourcePath);
          refreshed = profile.sourceSha256 === prefix + digest(before) && metricsSurvive(receipt.metrics, before, next);
        } catch { /* An unreadable or unsupported profile cannot prove the recorded metrics. */ }
        if (!refreshed) fail(`Profile source changed and requires native regeneration: ${file}`);
        // Some consumers record the revision named in the generated CSS, others the owner pin. Keep that choice.
        const generated = bytes => String(bytes).match(/Generated from [a-z-]+@([a-f0-9]{40}); profile sha256 ([a-f0-9]{64})/u);
        if (profile.sourceRevision === generated(previous(local))?.[1]) {
          const named = generated(prepared(local));
          if (named?.[2] !== digest(next)) fail(`Profile source changed and requires native regeneration: ${file}`);
          profile.sourceRevision = named[1];
        } else profile.sourceRevision = change.target;
        profile.sourceSha256 = prefix + digest(next);
      }
      profile.registryRevision = change.target;
      profile.projectionSha256 = prefix + digest(prepared(local));
      if (profile.runtimePath) {
        if (profile.runtimeSha256 !== prefix + digest(previous(profile.runtimePath))
          || digest(previous(profile.runtimePath)) !== digest(prepared(profile.runtimePath)))
          fail(`Runtime profile requires native regeneration: ${file}`);
      }
      advanceListedAssets(receipt, change, file, { find, digest, previous, prepared, readOwnerBlob, advances });
    } else if (receipt.sourceRevision) {
      receipt.sourceRevision = change.target;
      receipt.sourceSha256 = prefix + digest(prepared(local));
    } else {
      receipt.revision = change.target;
      receipt.sha256 = digest(prepared(projection[0]));
      if (receipt.runtimePath) {
        const runtime = find(receipt.runtimePath);
        if (!runtime || receipt.iconsSha256 !== digest(previous(runtime[0]))) fail(`Runtime receipt mismatch: ${file}`);
        receipt.iconsSha256 = digest(prepared(runtime[0]));
      }
    }
    writes.set(file, JSON.stringify(receipt, null, 2) + '\n');
  }
  return writes;
}

// Include missing relative modules from the same pinned owner as their importer.
export function planProjectionImports({ projections, catalog, readProjection, hasPath, readOwnerBlob }) {
  const updated = { ...projections }, writes = {};
  const queue = Object.entries(projections).filter(([file, row]) => row.pin && file.endsWith('.mjs'));
  for (let i = 0; i < queue.length; i++) {
    const [file, row] = queue[i];
    if (row.pin !== catalog.pins[row.owner]) fail(`Projection pin differs from owner catalog: ${file}`);
    const bytes = writes[file] ?? readProjection(file);
    const imports = bytes.toString('utf8').matchAll(/(?:^|\n)\s*(?:import|export)\s+(?:[^;\n]*?\s+from\s*)?['"](\.{1,2}\/[^'"\n]+\.mjs)['"]/gu);
    for (const [, specifier] of imports) {
      const destination = posix.normalize(posix.join(posix.dirname(file), specifier));
      const source = posix.normalize(posix.join(posix.dirname(row.source), specifier));
      if ([destination, source].some(path => path.startsWith('../') || path.startsWith('/')))
        fail(`Projection import escapes its root: ${file}`);
      if (hasPath(destination)) continue;
      if (writes[destination]) {
        if (updated[destination].owner !== row.owner || updated[destination].source !== source)
          fail(`Conflicting projection import: ${destination}`);
        continue;
      }
      if (updated[destination]) fail(`Missing registered projection: ${destination}`);
      const asset = catalog.assets.find(entry => entry[0] === row.owner && entry[1] === source);
      if (!asset) fail(`Unregistered owner import: ${source}`);
      const content = readOwnerBlob(row.owner, row.pin, source);
      if (gitBlob(content) !== asset[2]) fail(`Owner import differs from catalog: ${source}`);
      updated[destination] = { owner: row.owner, source, pin: row.pin };
      writes[destination] = content;
      queue.push([destination, updated[destination]]);
    }
  }
  return { projections: updated, writes };
}

export function planOwnerProjections({ projections, catalog, blob, readOwnerBlob, isOwnerAncestor }) {
  const projectionWrites = {};
  const projected = Object.fromEntries(Object.entries(projections).map(([file, row]) => {
    if (!row.pin) return [file, row];
    const pin = catalog.pins[row.owner];
    const owner = catalog.assets.find(asset => asset[0] === row.owner && asset[1] === row.source);
    if (!SHA.test(pin ?? '') || !owner)
      fail(`Refresh ${file} from its enrolled owner before the pin can advance`);
    if (isOwnerAncestor && row.pin !== pin && (!SHA.test(row.pin) || !isOwnerAncestor(row.owner, row.pin, pin)))
      fail(`Owner projection revision does not advance from its prior pin: ${file}`);
    const local = blob(file);
    if (local !== owner[2]) {
      if (!readOwnerBlob || !SHA.test(row.pin) || row.pin === pin)
        fail(`Refresh ${file} from its enrolled owner before the pin can advance`);
      const previous = readOwnerBlob(row.owner, row.pin, row.source);
      const next = readOwnerBlob(row.owner, pin, row.source);
      if (gitBlob(previous) !== local || gitBlob(next) !== owner[2])
        fail(`Owner projection differs from its pinned Git blob: ${file}`);
      projectionWrites[file] = next;
    }
    return [file, { ...row, pin }];
  }));
  return { projected, projectionWrites };
}

export function planConsumerPin({ manifest, lock, workflows, projections = {}, sourcePins = null, catalog, blob, target,
  isProtectedAncestor = null, readOwnerBlob = null, isOwnerAncestor = null }) {
  if (!SHA.test(target)) fail('Expected a full upstream revision');
  const current = exactPin(manifest.devDependencies?.['agentic-os']);
  const installed = lock.packages?.['node_modules/agentic-os'];
  if (!current || exactPin(lock.packages?.['']?.devDependencies?.['agentic-os']) !== current
    || !installed?.integrity?.startsWith('sha512-') || !installed.resolved?.endsWith(current))
    fail('Current package and lock pins must agree');
  const actionBindings = Object.values(workflows).flatMap(value => [...value.matchAll(ACTION)]);
  const hasOwnerAction = actionBindings.some(([, prefix]) => prefix.endsWith('/owner-reuse@'));
  const divergent = [...new Set(actionBindings.map(([, , revision]) => revision).filter(revision => revision !== current))];
  if ((actionBindings.length && !hasOwnerAction) || (divergent.length
    && (!isProtectedAncestor || ![current, ...divergent].every(isProtectedAncestor)))) {
    fail('Current owner action pins must agree with the runtime or prove protected owner ancestry');
  }
  const ownerPin = sourcePins === null ? undefined : JSON.parse(sourcePins)['agentic-os'];
  if (ownerPin !== undefined && ownerPin !== current) fail('Source owner pin must agree with the runtime');
  if (current === target && divergent.length === 0) return { changed: false, target };
  let sourcePinText = sourcePins;
  if (ownerPin !== undefined && ownerPin !== target) {
    const keyAndPin = /("agentic-os"\s*:\s*")([a-f0-9]{40})(")/gu;
    const matches = [...sourcePins.matchAll(keyAndPin)];
    if (matches.length !== 1 || matches[0][2] !== ownerPin) fail('Expected one explicit Agentic OS source pin');
    sourcePinText = sourcePins.replace(keyAndPin, (_, prefix, prior, suffix) => prefix + target + suffix);
  }
  const { projected, projectionWrites } = planOwnerProjections({ projections, catalog, blob, readOwnerBlob, isOwnerAncestor });
  return { changed: true, target, current, projected, sourcePinText, projectionWrites,
    workflows: Object.fromEntries(Object.entries(workflows).map(([file, value]) => [
      file, value.replace(ACTION, (_, prefix) => prefix + target),
    ])),
  };
}

function run(root, command, args) {
  return execFileSync(command, args, { cwd: root, encoding: 'utf8', timeout: 120_000, maxBuffer: 4 * 1024 * 1024 }).trim();
}

// True when both are exact and `revision` is `later` or one of its ancestors.
export function isAtOrBefore(revision, later, compare) {
  if (![revision, later].every(value => SHA.test(value ?? ''))) return false;
  if (revision === later) return true;
  const result = compare(revision, later);
  return result.status === 'ahead' && result.merge_base_commit?.sha === revision;
}

// A round keeps the owner revision it selected while main moves on. That revision must be part of protected main.
export function protectedRevision(root, selected = null) {
  const gh = (...args) => JSON.parse(run(root, 'gh', args));
  const branch = gh('api', `repos/${OWNER}/branches/main`);
  const main = branch.commit?.sha, revision = selected ?? main;
  if (!branch.protected || !SHA.test(main ?? '')) fail('Owner main must be protected and resolve to an exact revision');
  if (!isAtOrBefore(revision, main, (from, to) => gh('api', `repos/${OWNER}/compare/${from}...${to}`)))
    fail('Selected owner revision is not on protected main');
  const runs = gh('run', 'list', '--repo', OWNER, '--commit', revision, '--branch', 'main', '--event', 'push',
    '--workflow', 'ci.yml', '--limit', '1', '--json', 'databaseId,conclusion,headSha');
  const runInfo = runs[0];
  if (!runInfo?.databaseId || runInfo.headSha !== revision || runInfo.conclusion !== 'success')
    fail('Protected owner revision does not have successful push CI');
  const { jobs } = gh('run', 'view', String(runInfo.databaseId), '--repo', OWNER, '--json', 'jobs');
  if (!['budgets', 'test'].every(name => jobs.some(job => job.name === name && job.conclusion === 'success')))
    fail('Owner push CI lacks successful budgets and test jobs');
  const content = gh('api', `repos/${OWNER}/contents/catalog/owner-reuse.json?ref=${revision}`).content;
  return { target: revision, catalog: JSON.parse(Buffer.from(content, 'base64').toString('utf8')) };
}

// Replace only the owner entry. Resolving the entire consumer can rewrite unrelated Git pins.
export function planOwnerLockPin(manifestText, lockText, resolved, target) {
  if (!SHA.test(target)) fail('Expected a full upstream revision');
  const manifest = JSON.parse(manifestText), lock = JSON.parse(lockText);
  const prior = manifest.devDependencies?.['agentic-os'], entry = resolved?.packages?.['node_modules/agentic-os'];
  const previous = lock.packages?.['node_modules/agentic-os'];
  if (!exactPin(prior) || lock.packages?.['']?.devDependencies?.['agentic-os'] !== prior
    || !previous?.resolved?.endsWith(exactPin(prior)) || !entry?.resolved || entry.resolved !== ARCHIVE + target
    || !entry.integrity?.startsWith('sha512-') || Object.keys(resolved.packages).length !== 2
    || Object.keys(entry.dependencies ?? {}).length || Object.keys(entry.optionalDependencies ?? {}).length
    || Object.keys(entry.peerDependencies ?? {}).some(name => !entry.peerDependenciesMeta?.[name]?.optional))
    fail('Owner package requires a wider lock resolution or has an invalid pin');
  const token = JSON.stringify(prior), next = ARCHIVE + target;
  if (manifestText.split(token).length !== 2) fail('Ambiguous owner package specification');
  lock.packages[''].devDependencies['agentic-os'] = next;
  for (const flag of ['dev', 'optional', 'devOptional', 'peer']) if (flag in previous) entry[flag] = previous[flag];
  lock.packages['node_modules/agentic-os'] = entry;
  const compact = !lockText.trim().includes('\n');
  const eol = lockText.endsWith('\r\n') ? '\r\n' : lockText.endsWith('\n') ? '\n' : '';
  const updated = JSON.parse(manifestText.replace(token, JSON.stringify(next)));
  if (updated.scripts) updated.scripts = reconcileInstalledDependencyHooks(updated.scripts);
  const manifestEol = manifestText.endsWith('\r\n') ? '\r\n' : manifestText.endsWith('\n') ? '\n' : '';
  return { manifest: JSON.stringify(updated, null, 2).replace(/\n/g, manifestEol || '\n') + manifestEol,
    lock: JSON.stringify(lock, null, compact ? undefined : 2) + eol };
}

function resolveOwnerLock(target) {
  const temp = mkdtempSync(resolve(tmpdir(), 'agentic-os-pin-'));
  try {
    writeFileSync(resolve(temp, 'package.json'), '{"private":true}\n');
    run(temp, 'npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund',
      '--save-dev', '--save-exact', ARCHIVE + target]);
    return JSON.parse(readFileSync(resolve(temp, 'package-lock.json'), 'utf8'));
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

export function promoteConsumerPin(root, release = null) {
  root = realpathSync(root);
  const pathFor = file => {
    const path = resolve(root, file);
    if (relative(root, path) !== file || !lstatSync(path).isFile() || realpathSync(path) !== path)
      fail(`Expected a regular tracked consumer file: ${file}`);
    return path;
  };
  const read = file => readFileSync(pathFor(file), 'utf8');
  const git = (...args) => run(root, 'git', args);
  if (git('status', '--porcelain=v1', '--untracked-files=all')) fail('Start from a clean consumer checkout');
  const { target, catalog, isProtectedAncestor, readOwnerBlob, isOwnerAncestor } = release ?? protectedRevision(root);
  const manifest = JSON.parse(read('package.json'));
  const originalLock = read('package-lock.json');
  const lock = JSON.parse(originalLock);
  const files = git('ls-files', '--', '.github/workflows').split('\n').filter(file => /\.ya?ml$/u.test(file));
  const workflows = Object.fromEntries(files.map(file => [file, read(file)]));
  const projectionPath = '.agentic-os/owner-projections.json';
  const projections = git('ls-files', '--', projectionPath) ? JSON.parse(read(projectionPath)) : {};
  const [sourcePinPath = null, ...extraPins] = SOURCE_PIN_PATHS.filter(path => git('ls-files', '--', path));
  if (extraPins.length) fail('Expected at most one source owner pin file');
  const sourcePins = sourcePinPath && read(sourcePinPath);
  const candidate = planConsumerPin({ manifest, lock, workflows, projections, sourcePins, catalog, target,
    isProtectedAncestor, readOwnerBlob, isOwnerAncestor, blob: file => {
    const path = relative(root, resolve(root, file));
    if (!path || isAbsolute(path) || path.startsWith('../') || path !== file) fail('Projection must be repository-relative');
    return git('rev-parse', '--verify', 'HEAD:' + file);
  } });
  if (!candidate.changed) return candidate;
  const plannedFiles = ['package.json', 'package-lock.json',
    ...files.filter(file => candidate.workflows[file] !== workflows[file]),
    ...(!same(projections, candidate.projected) ? [projectionPath] : []),
    ...(candidate.sourcePinText !== sourcePins ? [sourcePinPath] : []),
    ...Object.keys(candidate.projectionWrites)];
  if (new Set(plannedFiles).size !== plannedFiles.length) fail('Projection overlaps a reserved consumer file');
  const original = new Map(plannedFiles.map(file => [file, readFileSync(pathFor(file))]));
  try {
    const prepared = planOwnerLockPin(read('package.json'), originalLock, resolveOwnerLock(target), target);
    writeFileSync(pathFor('package.json'), prepared.manifest);
    writeFileSync(pathFor('package-lock.json'), prepared.lock);
    for (const file of plannedFiles.slice(2)) {
      const value = Object.hasOwn(candidate.projectionWrites, file) ? candidate.projectionWrites[file]
        : file === projectionPath ? JSON.stringify(candidate.projected, null, 2) + '\n'
        : file === sourcePinPath ? candidate.sourcePinText : candidate.workflows[file];
      writeFileSync(pathFor(file), value);
    }
  } catch (error) {
    for (const [file, value] of original) {
      if (!readFileSync(pathFor(file)).equals(value)) writeFileSync(pathFor(file), value);
    }
    throw error;
  }
  return { changed: true, target, prior: candidate.current, files: plannedFiles };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.length !== 3) fail('Usage: node scripts/promote-consumer-pin.mjs <consumer-root>');
  console.log(JSON.stringify(promoteConsumerPin(resolve(process.argv[2]))));
}
