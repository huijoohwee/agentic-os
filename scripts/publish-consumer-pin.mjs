import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { planOwnerProjections, planProjectionImports, promoteConsumerPin, protectedRevision,
  reconcileProjectionReceipts, reconcileWorkspacePins } from './promote-consumer-pin.mjs';
import { changedOwnerInputs, ownerPackageRevision } from './consumer-pin-inputs.mjs';
import { applySheetsProjection, makeSheetsProjection, refreshBaseViews } from './prepare-sheets-pin-projection.mjs';
import { reconcileBaseBrowserArtifact } from './reconcile-consumer-artifact.mjs';

const owner = 'huijoohwee/agentic-os';
const fleet = new URL('../catalog/fleet-ownership.json', import.meta.url);
const catalog = new URL('../catalog/owner-reuse.json', import.meta.url);
const sha = /^[a-f0-9]{40}$/u;
const slug = /^[a-z0-9][a-z0-9.-]*$/u;
const branchPattern = /^agent\/pin-([a-f0-9]{12})-([a-f0-9]{12})(?:-([a-f0-9]{12}))?\/agentic-os-pin$/u;
const scope = 'agentic-os-pin';
const policyPath = '.agentic-os.json';
const localPublishers = new Set([
  '.github/workflows/promote-agentic-os.yml',
]);

function command(root, executable, ...args) {
  return execFileSync(executable, args, {
    cwd: root, encoding: 'utf8', timeout: 120_000, maxBuffer: 8 * 1024 * 1024,
  }).trimEnd();
}

function api(root, ...args) {
  return JSON.parse(command(root, 'gh', 'api', ...args));
}

export function fleetPinTargets(registry) {
  return registry.repositories.map(({ id }) => id.match(/^github\.com\/huijoohwee\/([a-z0-9][a-z0-9.-]*)$/u)?.[1])
    .filter(name => name && name !== 'agentic-os');
}

function requireTarget(name) {
  if (!fleetPinTargets(JSON.parse(readFileSync(fleet))).includes(name)) {
    throw new Error('Repository is outside the registered fleet pin publishers');
  }
}

function mainRevision(root, repository, publish = false) {
  const settings = api(root, `repos/${repository}`);
  const branch = api(root, `repos/${repository}/branches/main`);
  if (settings.visibility !== 'public' || settings.default_branch !== 'main'
    || !branch.protected || !sha.test(branch.commit?.sha ?? '')) {
    throw new Error(`${repository} requires a public checkout and exact protected main`);
  }
  if (publish) {
    const classic = branch.protection?.required_status_checks?.contexts ?? [];
    const rules = api(root, `repos/${repository}/rules/branches/main`);
    const required = new Set([...classic, ...rules.flatMap(rule => rule.type === 'required_status_checks'
      ? rule.parameters.required_status_checks.map(check => check.context) : [])]);
    const profile = JSON.parse(readFileSync(`${root}/${policyPath}`));
    if (profile.repository?.toLowerCase() !== `github.com/${repository}` || !profile.requiredChecks?.length
      || profile.requiredChecks.some(check => !required.has(check))) {
      throw new Error('Provider required checks do not cover the consumer release profile');
    }
    if (!settings.allow_auto_merge || !settings.allow_squash_merge) {
      throw new Error(`${repository} needs squash and protected auto-merge enabled`);
    }
  }
  return branch.commit.sha;
}

function output(values) {
  for (const value of Object.values(values)) {
    if (String(value).includes('\n') || String(value).includes('\r')) throw new Error('Invalid workflow output');
  }
  if (process.env.GITHUB_OUTPUT) {
    writeFileSync(process.env.GITHUB_OUTPUT, Object.entries(values).map(([key, value]) => `${key}=${value}\n`).join(''), { flag: 'a' });
  }
}

function proveOwnerAncestor(root, prior, revision) {
  try {
    command(root, 'git', 'merge-base', '--is-ancestor', prior, revision);
    return true;
  } catch (error) {
    if (error.status === 1) return false;
    throw error;
  }
}

function ownerBlobReader(root, ownerCatalog) {
  const cache = new Map();
  return (name, revision, path) => {
    if (!Object.hasOwn(ownerCatalog.pins, name) || !/^[a-z0-9][a-z0-9-]*$/u.test(name)
      || !sha.test(revision ?? '') || !/^[a-zA-Z0-9_./-]+$/u.test(path ?? '')
      || path.split('/').some(part => !part || part === '.' || part === '..')) {
      throw new Error('Expected an enrolled owner, exact revision and repository path');
    }
    const key = `${name}/${revision}/${path}`;
    if (!cache.has(key)) {
      const entry = api(root, `repos/huijoohwee/${name}/contents/${path}?ref=${revision}`);
      if (entry.type !== 'file' || entry.encoding !== 'base64' || entry.size > 500_000)
        throw new Error(`Owner projection is not a bounded Git file: ${key}`);
      cache.set(key, Buffer.from(entry.content, 'base64'));
    }
    return cache.get(key);
  };
}

function ownerAncestry(root, ownerCatalog) {
  const cache = new Map();
  return (name, prior, target) => {
    if (!Object.hasOwn(ownerCatalog.pins, name) || !/^[a-z0-9][a-z0-9-]*$/u.test(name)
      || ![prior, target].every(value => sha.test(value))) return false;
    const key = `${name}/${prior}...${target}`;
    if (!cache.has(key)) {
      const comparison = api(root, `repos/huijoohwee/${name}/compare/${prior}...${target}`);
      cache.set(key, comparison.status === 'ahead' && comparison.merge_base_commit?.sha === prior);
    }
    return cache.get(key);
  };
}

// Inspect each distinct prior revision once. The checkout contains the selected
// owner tree, and older trees are fetched only when they are actually needed.
export function selectChangedConsumers(names, root, target, observe) {
  const comparisons = new Map();
  const decisions = [];
  const ownerCatalog = JSON.parse(readFileSync(catalog));
  for (const name of names) {
    let prior = null, manifest;
    try {
      manifest = observe('manifest', name);
      prior = ownerPackageRevision(manifest);
    } catch {
      decisions.push({ name, reason: 'unreadable-manifest', prepare: true });
      continue;
    }
    if (!prior) {
      decisions.push({ name, reason: 'unknown-pin', prepare: true });
      continue;
    }
    if (enrolledPackageDrift(manifest, ownerCatalog)) {
      decisions.push({ name, reason: 'enrolled-package-drift', prepare: true });
      continue;
    }
    if (prior === target) {
      decisions.push({ name, reason: 'current', prepare: false });
      continue;
    }
    if (!comparisons.has(prior)) {
      let changes = null;
      try {
        observe('ensure-tree', prior);
        changes = changedOwnerInputs(root, prior, target);
        if (changes?.length === 0 && !observe('ancestor', prior)) changes = null;
      } catch {
        changes = null;
      }
      comparisons.set(prior, changes);
    }
    const changes = comparisons.get(prior);
    decisions.push({ name, reason: changes === null ? 'unproven-inputs' : changes.length ? 'changed-inputs' : 'unchanged-inputs',
      prepare: changes === null || changes.length > 0 });
  }
  return decisions;
}

export function enrolledPackageDrift(manifest, catalog) {
  return ['dependencies', 'devDependencies'].some(section =>
    Object.entries(manifest[section] ?? {}).some(([name, spec]) =>
      name !== 'agentic-os' && Object.hasOwn(catalog.pins, name) && typeof spec === 'string'
      && spec.startsWith('github:') && spec !== `github:huijoohwee/${name}#${catalog.pins[name]}`));
}

function fleetObservation(root, target, operation, value) {
  if (operation === 'manifest') {
    const result = api(root, `repos/huijoohwee/${value}/contents/package.json?ref=main`);
    return JSON.parse(Buffer.from(result.content, 'base64').toString('utf8'));
  }
  if (operation === 'ensure-tree') {
    try {
      command(root, 'git', 'rev-parse', '--verify', `${value}^{commit}`);
    } catch {
      command(root, 'git', 'fetch', '--no-tags', '--depth=1', `https://github.com/${owner}.git`, value);
    }
    return;
  }
  if (operation === 'ancestor') {
    const comparison = api(root, `repos/${owner}/compare/${value}...${target}`);
    return comparison.status === 'ahead' && comparison.merge_base_commit?.sha === value;
  }
  throw new Error('Unknown fleet observation');
}

export function reconcileReleaseFingerprints(text, files, previousBytes, preparedBytes) {
  const inventory = JSON.parse(text).files;
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  let updated = text;
  for (const file of files.filter(path => Object.hasOwn(inventory, path))) {
    const previous = inventory[file];
    if (previous !== digest(previousBytes(file))) {
      throw new Error('Release fingerprint already differs from the protected consumer source: ' + file);
    }
    const binding = JSON.stringify(file) + ': ' + JSON.stringify(previous);
    if (updated.split(binding).length !== 2) throw new Error('Expected one exact release fingerprint: ' + file);
    updated = updated.replace(binding, JSON.stringify(file) + ': ' + JSON.stringify(digest(preparedBytes(file))));
  }
  return updated;
}

// Commerce's sync-source writes this receipt and keeps its CSS in another folder, so the shared step must not guess at it.
export const COMMERCE_NATIVE_RECEIPTS = Object.freeze(['config/shared-ui-profile.pin.json']);
export const genericReceipts = (files, native) => files.filter(file => file && !native.includes(file));

// Advance exact Git dependencies enrolled in the same owner catalog as the OS pin.
export function planEnrolledPackages(manifest, lock, catalog, isAncestor) {
  const changes = [];
  for (const section of ['dependencies', 'devDependencies']) {
    for (const [name, spec] of Object.entries(manifest[section] ?? {})) {
      if (name === 'agentic-os' || !Object.hasOwn(catalog.pins, name) || !String(spec).startsWith('github:')) continue;
      const prefix = `github:huijoohwee/${name}#`;
      const prior = spec.startsWith(prefix) ? spec.slice(prefix.length) : '';
      const target = catalog.pins[name];
      if (!sha.test(prior) || !sha.test(target ?? '') || lock.packages?.['']?.[section]?.[name] !== spec
        || !lock.packages?.[`node_modules/${name}`]?.resolved?.endsWith('#' + prior))
        throw new Error(`Invalid enrolled package pin: ${name}`);
      if (prior === target) continue;
      if (!isAncestor(name, prior, target)) throw new Error(`Package pin is not an owner advance: ${name}`);
      changes.push({ name, section, spec, next: prefix + target, prior, target });
    }
  }
  return changes;
}

export function reconcileEnrolledPackages(root, catalog, plan, nativeReceipts = []) {
  const manifestText = readFileSync(`${root}/package.json`, 'utf8');
  const lockText = readFileSync(`${root}/package-lock.json`, 'utf8');
  const lock = JSON.parse(lockText);
  const changes = planEnrolledPackages(JSON.parse(manifestText), lock, catalog, ownerAncestry(root, catalog));
  if (!changes.length) return [];
  const temp = mkdtempSync(`${tmpdir()}/enrolled-package-lock-`);
  let updated = manifestText;
  try {
    writeFileSync(`${temp}/package.json`, '{"private":true}\n');
    execFileSync('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund',
      '--save-exact', ...changes.map(change => change.next)], { cwd: temp, timeout: 300_000, maxBuffer: 8 * 1024 * 1024 });
    const resolved = JSON.parse(readFileSync(`${temp}/package-lock.json`, 'utf8')).packages;
    if (Object.keys(resolved).length !== changes.length + 1) throw new Error('Enrolled packages require a wider lock resolution');
    for (const { name, section, spec, next, target } of changes) {
      const key = 'node_modules/' + name, entry = resolved[key], previous = lock.packages[key];
      if (!entry?.resolved?.endsWith('#' + target) || !entry.integrity?.startsWith('sha512-')
        || Object.keys(entry.dependencies ?? {}).length || Object.keys(entry.optionalDependencies ?? {}).length
        || Object.keys(entry.peerDependencies ?? {}).some(peer => !entry.peerDependenciesMeta?.[peer]?.optional))
        throw new Error('Enrolled package requires a wider lock resolution: ' + name);
      const token = JSON.stringify(spec);
      if (updated.split(token).length !== 2) throw new Error('Ambiguous enrolled package specification');
      updated = updated.replace(token, JSON.stringify(next));
      lock.packages[''][section][name] = next;
      for (const flag of ['dev', 'optional', 'devOptional', 'peer']) if (flag in previous) entry[flag] = previous[flag];
      lock.packages[key] = entry;
    }
    const tracked = file => command(root, 'git', 'ls-files', '--error-unmatch', '--', file);
    const read = file => readFileSync(`${root}/${file}`, 'utf8');
    const workspaces = reconcileWorkspacePins(lock, changes, file => { tracked(file); return read(file); });
    const projectionPath = '.agentic-os/owner-projections.json';
    const receipts = existsSync(`${root}/${projectionPath}`) ? reconcileProjectionReceipts({
      projections: JSON.parse(read(projectionPath)), changes,
      files: genericReceipts(command(root, 'git', 'ls-files', '--', '*.pin.json').split('\n'), nativeReceipts), readReceipt: read,
      previous: file => execFileSync('git', ['show', `HEAD:${file}`], { cwd: root, maxBuffer: 8 * 1024 * 1024 }),
      prepared: file => readFileSync(`${root}/${file}`), readOwnerBlob: ownerBlobReader(root, catalog),
      isOwnerAncestor: ownerAncestry(root, catalog),
    }) : new Map();
    for (const [file, value] of [...workspaces, ...receipts]) {
      writeFileSync(`${root}/${file}`, value);
      if (!plan.files.includes(file)) plan.files.push(file);
    }
    const compact = !lockText.trim().includes('\n');
    const eol = lockText.endsWith('\r\n') ? '\r\n' : lockText.endsWith('\n') ? '\n' : '';
    writeFileSync(`${root}/package.json`, updated);
    writeFileSync(`${root}/package-lock.json`, JSON.stringify(lock, null, compact ? undefined : 2) + eol);
  } finally { rmSync(temp, { recursive: true, force: true }); }
  for (const file of ['package.json', 'package-lock.json']) if (!plan.files.includes(file)) plan.files.push(file);
  return changes.map(change => change.name);
}

// The projection job selects Base main; the promote job must reuse that exact commit.
export function selectBaseRevision(main, isAncestor, projecting, projected) {
  if (projecting) return main();
  if (!projected) return null;
  const current = main();
  if (projected !== current && !isAncestor('agentic-base', projected, current)) throw new Error('Sheets Base bundle is not on protected Base main');
  return projected;
}

function reconcileCommerceGeo(root, plan) {
  const run = (executable, args) => execFileSync(executable, args, {
    cwd: root, timeout: 300_000, maxBuffer: 8 * 1024 * 1024,
  });
  run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund']);
  run('node', ['scripts/agentic-geo-projection.mjs', '--write']);
  for (const file of ['package.json', 'package-lock.json', 'config/agentic-geo-core.pin.json',
    'public/local-first/agentic-geo-core.mjs', 'public/local-first/geo-svg-view.mjs']) {
    if (!plan.files.includes(file)) plan.files.push(file);
  }
}

export function reconcilePlanningSnapshot(snapshot, projections, previousBytes, preparedBytes) {
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  const pins = snapshot.pins.map(pin => {
    const file = `public/local-first/${pin.asset}`;
    const projection = projections[file];
    if (!projection?.pin || projection.owner !== pin.owner || projection.source !== pin.path
      || snapshot[pin.owner] !== pin.revision || digest(previousBytes(file)) !== pin.sha256)
      throw new Error(`Planning projection does not match its owner receipt: ${file}`);
    return { ...pin, revision: projection.pin, sha256: digest(preparedBytes(file)) };
  });
  const revisions = Object.fromEntries(pins.map(pin => [pin.owner, pin.revision]));
  if (pins.some(pin => revisions[pin.owner] !== pin.revision)) throw new Error('Planning owner revisions disagree');
  return { ...snapshot, ...revisions, pins };
}

function reconcileCommercePlanning(root, plan) {
  const path = 'config/planning-sources.pin.json';
  const original = readFileSync(`${root}/${path}`, 'utf8');
  const projections = JSON.parse(readFileSync(`${root}/.agentic-os/owner-projections.json`, 'utf8'));
  const updated = reconcilePlanningSnapshot(JSON.parse(original), projections,
    file => execFileSync('git', ['show', `HEAD:${file}`], { cwd: root, maxBuffer: 500_000, timeout: 5000 }),
    file => readFileSync(`${root}/${file}`));
  const text = JSON.stringify(updated, null, 2) + '\n';
  if (text !== original) {
    writeFileSync(`${root}/${path}`, text);
    plan.files.push(path);
  }
}

export function reconcileCommerceAssets(root, plan, run = command) {
  if (!plan.files.some(file => /^public\/local-first\/[a-z][a-z0-9.-]*\.mjs$/u.test(file))) return;
  const hook = 'scripts/local-first-release/reconcile-owner-assets.mjs';
  const files = JSON.parse(run(root, 'node', hook, '--write', ...plan.files));
  if (!Array.isArray(files) || new Set(files).size !== files.length
    || files.some(file => typeof file !== 'string' || !/^(scripts|src|public)\/[a-zA-Z0-9_./-]+$/u.test(file)
      || file.split('/').includes('..'))) throw new Error('Invalid Commerce asset reconciliation result');
  for (const file of files) {
    run(root, 'git', 'ls-files', '--error-unmatch', '--', file);
    if (!plan.files.includes(file)) plan.files.push(file);
  }
}

function reconcileCommerceDesignSystem(root, plan, catalog) {
  const path = 'config/design-system-static-release.json';
  const prior = JSON.parse(readFileSync(`${root}/${path}`, 'utf8')).source?.revision;
  const target = catalog.pins['agentic-design-system'];
  if (prior === target) return;
  if (!sha.test(prior ?? '') || !sha.test(target ?? '') || !ownerAncestry(root, catalog)('agentic-design-system', prior, target))
    throw new Error('Commerce static release is not an owner advance');
  const temp = mkdtempSync(`${tmpdir()}/commerce-design-owner-`);
  try {
    const source = `${temp}/source`;
    command(root, 'git', 'clone', '--quiet', '--no-checkout', 'https://github.com/huijoohwee/agentic-design-system.git', source);
    command(source, 'git', 'checkout', '--quiet', '--detach', target);
    command(root, 'node', 'scripts/design-system-release.mjs', 'sync-source', source, target);
    const changed = [command(root, 'git', 'diff', '--name-only'),
      command(root, 'git', 'ls-files', '--others', '--exclude-standard')].flatMap(list => list.split('\n').filter(Boolean));
    const pins = new Set(['config/design-system-static-release.json', 'config/shared-ui-profile.pin.json',
      'config/floating-panel.pin.json', 'config/collection-layout.pin.json', 'config/dashboard-renderer.pin.json', 'config/toolbar.pin.json',
      'src/generated/design-typography.json']);
    for (const file of changed) {
      if (plan.files.includes(file)) continue;
      if (!pins.has(file) && !/^public\/(agentic-design-system|local-first)\//u.test(file))
        throw new Error(`Unexpected Commerce design release path: ${file}`);
      plan.files.push(file);
    }
    const release = JSON.parse(readFileSync(`${root}/${path}`, 'utf8'));
    const [receipt] = COMMERCE_NATIVE_RECEIPTS.map(file => JSON.parse(readFileSync(`${root}/${file}`, 'utf8')));
    if (release.source?.revision !== target || JSON.stringify(receipt.profile) !== JSON.stringify(release.profilePins?.sharedUi))
      throw new Error('Commerce static release did not advance to the selected owner');
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

export function prepareConsumer(root, name, revision, projectSheets = false) {
  requireTarget(name);
  const repository = `huijoohwee/${name}`;
  const git = (...args) => command(root, 'git', ...args);
  if (!sha.test(revision) || mainRevision(root, owner) !== revision) {
    throw new Error('Protected owner revision moved after fleet selection');
  }
  const base = git('rev-parse', 'HEAD');
  if (!sha.test(base) || mainRevision(root, repository) !== base
    || git('remote', 'get-url', 'origin').toLowerCase().replace(/\.git$/u, '') !== `https://github.com/${repository}`) {
    throw new Error('Consumer checkout does not match current protected main');
  }
  const ownerCatalog = JSON.parse(readFileSync(catalog));
  const readOwnerBlob = ownerBlobReader(root, ownerCatalog);
  if (name === 'agentic-graph') {
    const prepared = JSON.parse(command(root, 'node', 'scripts/promote-agentic-canvas-os-revision.mjs',
      '--prepare-central', revision));
    const expected = [
      '.github/workflows/adlc-authority.yml',
      '.github/workflows/integration.yml',
      'docs/documents/agentic-graph-adlc-authority-enrollment-prd-tad-adr-mvp-gtm.md',
      'docs/runtime-readiness-contract.md',
      'package-lock.json',
      'package.json',
    ].sort();
    if (prepared.target !== revision || prepared.base !== base) {
      throw new Error('Graph adapter returned a different target or base');
    }
    if (!(prepared.changed === false && prepared.status === 'current') && (prepared.changed !== true
      || !Array.isArray(prepared.files) || JSON.stringify([...prepared.files].sort()) !== JSON.stringify(expected))) {
      throw new Error('Graph adapter returned a different reserved file set');
    }
    const plan = { files: prepared.changed ? [...expected] : [] };
    const projectionPath = '.agentic-os/owner-projections.json';
    const original = readFileSync(`${root}/${projectionPath}`, 'utf8');
    const projections = JSON.parse(original);
    const { projected, projectionWrites } = planOwnerProjections({ projections, catalog: ownerCatalog, readOwnerBlob,
      isOwnerAncestor: ownerAncestry(root, ownerCatalog), blob: file => git('rev-parse', '--verify', `HEAD:${file}`) });
    for (const [file, bytes] of Object.entries(projectionWrites)) {
      writeFileSync(`${root}/${file}`, bytes);
      plan.files.push(file);
    }
    if (JSON.stringify(projected) !== JSON.stringify(projections)) {
      writeFileSync(`${root}/${projectionPath}`, JSON.stringify(projected, null, 2) + '\n');
      plan.files.push(projectionPath);
    }
    reconcileEnrolledPackages(root, ownerCatalog, plan);
    if (!plan.files.length) return prepared;
    const files = [...new Set(plan.files)].sort();
    git('add', '--all', '--', ...files);
    if (git('diff', '--name-only') || git('ls-files', '--others', '--exclude-standard')) {
      throw new Error('Unexpected unstaged changes after preparing Graph pin');
    }
    if (JSON.stringify(git('diff', '--cached', '--name-only').split('\n').sort()) !== JSON.stringify(files)) {
      throw new Error('Graph staged paths differ from the reserved pin projection');
    }
    git('diff', '--cached', '--check');
    return { changed: true, target: revision, base, tree: git('write-tree') };
  }
  const paths = git('ls-files').split('\n');
  if (paths.some(file => localPublishers.has(file))) return { changed: false, status: 'native-publisher' };
  if (!paths.includes(policyPath)) throw new Error('Missing consumer release profile');
  const profile = JSON.parse(readFileSync(`${root}/${policyPath}`));
  if (profile.repository?.toLowerCase() !== `github.com/${repository}` || !profile.requiredChecks?.length) {
    throw new Error('Consumer release profile does not match its repository and required checks');
  }
  let plan = promoteConsumerPin(root, {
    target: revision,
    catalog: ownerCatalog,
    readOwnerBlob,
    isOwnerAncestor: ownerAncestry(root, ownerCatalog),
    isProtectedAncestor: prior => proveOwnerAncestor(realpathSync(new URL('..', import.meta.url)), prior, revision),
  });
  if (!plan.changed) {
    const manifest = JSON.parse(readFileSync(`${root}/package.json`));
    if (!enrolledPackageDrift(manifest, ownerCatalog)) return { changed: false, status: 'current' };
    plan = { ...plan, changed: true, files: [] };
  }
  const projectionPath = '.agentic-os/owner-projections.json';
  if (existsSync(`${root}/${projectionPath}`)) {
    const projections = JSON.parse(readFileSync(`${root}/${projectionPath}`, 'utf8'));
    const imports = planProjectionImports({ projections, catalog: ownerCatalog, readOwnerBlob,
      readProjection: file => readFileSync(`${root}/${file}`), hasPath: file => existsSync(`${root}/${file}`) });
    for (const [file, bytes] of Object.entries(imports.writes)) {
      mkdirSync(dirname(`${root}/${file}`), { recursive: true });
      writeFileSync(`${root}/${file}`, bytes, { flag: 'wx' });
      plan.files.push(file);
    }
    if (Object.keys(imports.writes).length) {
      writeFileSync(`${root}/${projectionPath}`, JSON.stringify(imports.projections, null, 2) + '\n');
      if (!plan.files.includes(projectionPath)) plan.files.push(projectionPath);
    }
  }
  const packages = reconcileEnrolledPackages(root, ownerCatalog, plan, name === 'agentic-commerce-os' ? COMMERCE_NATIVE_RECEIPTS : []);
  if (name === 'agentic-base' && packages.includes('agentic-design-system')) reconcileBaseBrowserArtifact(root, plan);
  let baseRevision;
  if (name === 'agentic-sheets') {
    const views = refreshBaseViews(root, plan, { design: ownerCatalog.pins['agentic-design-system'], readOwnerBlob,
      base: () => selectBaseRevision(() => mainRevision(root, 'huijoohwee/agentic-base'), ownerAncestry(root, ownerCatalog),
        projectSheets, process.env.AOS_SHEETS_BASE_REVISION) });
    if (!views.ready) {
      console.log('agentic-sheets waits: agentic-base main does not embed the selected Design System profile yet. A later run retries after the agentic-base pin PR merges.');
      return { changed: false, status: 'waiting-for-agentic-base' };
    }
    baseRevision = views.baseRevision ?? '';
  }
  if (name === 'agentic-commerce-os') {
    if (packages.includes('agentic-design-system')) reconcileCommerceDesignSystem(root, plan, ownerCatalog);
    if (packages.includes('agentic-geo')) reconcileCommerceGeo(root, plan);
    reconcileCommercePlanning(root, plan);
    reconcileCommerceAssets(root, plan);
  }
  if (name === 'gamexr') {
    const path = 'docs/drone/evidence/source-snapshot.json';
    const text = readFileSync(`${root}/${path}`, 'utf8');
    const updated = reconcileReleaseFingerprints(text, plan.files,
      file => execFileSync('git', ['show', `HEAD:${file}`], { cwd: root, maxBuffer: 500_000, timeout: 5000 }),
      file => readFileSync(`${root}/${file}`));
    if (updated !== text) {
      writeFileSync(`${root}/${path}`, updated);
      plan.files.push(path);
    }
  }
  git('add', '--', ...plan.files);
  if (projectSheets) return { changed: true, base, baseRevision, patch: makeSheetsProjection(root, revision) };
  if (name === 'agentic-sheets') {
    applySheetsProjection(root, process.env.AOS_SHEETS_PATCH, base, process.env.AOS_SHEETS_PATCH_BASE);
  }
  if (git('diff', '--name-only') || git('ls-files', '--others', '--exclude-standard')) {
    throw new Error('Unexpected unstaged changes after preparing the pin');
  }
  git('diff', '--cached', '--check');
  return { changed: true, target: revision, base, tree: git('write-tree') };
}

export function findPublisherCandidate(pulls, repository, app) {
  const matches = pulls.filter(pull => branchPattern.test(pull.head?.ref ?? ''));
  if (matches.length > 1) throw new Error('More than one open fleet pin candidate');
  const [pull] = matches;
  if (!pull) return null;
  if (pull.user?.login !== `${app}[bot]` || pull.head?.repo?.full_name?.toLowerCase() !== repository
    || pull.base?.ref !== 'main' || !sha.test(pull.head.sha ?? '')) {
    throw new Error(`Fleet pin namespace is held by another publisher on #${pull.number}`);
  }
  return pull;
}

function preservePreviousCandidate(root, ownerRoot, endpoint, pull, target, base, tree) {
  const [commit, ...extra] = api(root, `${endpoint}/commits`);
  const [, oldTarget, oldBase] = branchPattern.exec(pull.head.ref);
  const oldTitle = `Promote Agentic OS ${oldTarget}`;
  const parents = commit?.parents ?? [];
  if (!commit || extra.length || commit.sha !== pull.head.sha || commit.commit.message !== oldTitle
    || pull.title !== oldTitle || parents.length !== 1 || !parents[0].sha.startsWith(oldBase)) {
    throw new Error(`Fleet pin #${pull.number} is not a single generated commit`);
  }
  if (target.startsWith(oldTarget) && base === parents[0].sha && commit.commit.tree.sha === tree) {
    return true;
  }
  command(root, 'git', 'merge-base', '--is-ancestor', parents[0].sha, base);
  const previousOwner = command(ownerRoot, 'git', 'rev-parse', '--verify', `${oldTarget}^{commit}`);
  command(ownerRoot, 'git', 'merge-base', '--is-ancestor', previousOwner, target);
  const current = api(root, endpoint);
  if (current.state !== 'open' || current.head.sha !== pull.head.sha || current.body !== pull.body
    || current.comments || current.review_comments || api(root, `${endpoint}/reviews`).length) {
    throw new Error(`Fleet pin #${pull.number} changed or has existing discussion or review`);
  }
  command(root, 'gh', 'pr', 'close', String(pull.number), '--repo', pull.base.repo.full_name);
  return false;
}

export function publishConsumer(root, ownerRoot, name, app, target, base, tree) {
  requireTarget(name);
  if (!slug.test(app) || ![target, base, tree].every(value => sha.test(value))) {
    throw new Error('Publication requires an installation identity and exact candidate revisions');
  }
  const repository = `huijoohwee/${name}`;
  const git = (...args) => command(root, 'git', ...args);
  const protectedOwnerRef = git('ls-remote', `https://github.com/${owner}.git`, 'refs/heads/main');
  if (protectedOwnerRef !== `${target}\trefs/heads/main` || mainRevision(root, repository, true) !== base
    || git('rev-parse', 'HEAD') !== base || git('write-tree') !== tree) {
    throw new Error('Owner, consumer or staged candidate moved after preparation');
  }
  const pulls = api(root, '--paginate', '--slurp', `repos/${repository}/pulls?state=open&base=main&per_page=100`).flat();
  const previous = findPublisherCandidate(pulls, repository, app);
  if (previous && preservePreviousCandidate(root, ownerRoot, `repos/${repository}/pulls/${previous.number}`, previous, target, base, tree)) {
    command(root, 'gh', 'pr', 'merge', String(previous.number), '--repo', repository, '--auto', '--squash', '--match-head-commit', previous.head.sha);
    return previous.html_url;
  }
  if (mainRevision(root, repository) !== base) throw new Error('Consumer main advanced while acquiring publication scope');
  const branch = `agent/pin-${target.slice(0, 12)}-${base.slice(0, 12)}-${tree.slice(0, 12)}/${scope}`;
  const title = `Promote Agentic OS ${target.slice(0, 12)}`;
  git('switch', '--create', branch);
  git('-c', `user.name=${app}[bot]`, '-c', `user.email=${app}[bot]@users.noreply.github.com`, 'commit', '-m', title);
  const head = git('rev-parse', 'HEAD');
  command(root, 'gh', 'auth', 'setup-git', '--hostname', 'github.com');
  git('push', 'origin', `HEAD:refs/heads/${branch}`);
  const body = `---\naction: /change\nscope: "#agentic.os.pin"\nactor: "@${app}"\nbase_sha: "${base}"\n---\n\nPromote the protected Agentic OS revision ${target} through the shared consumer pin reconciler.`;
  const pr = command(root, 'gh', 'pr', 'create', '--repo', repository, '--base', 'main', '--head', branch, '--title', title, '--body', body);
  command(root, 'gh', 'pr', 'merge', pr, '--repo', repository, '--auto', '--squash', '--match-head-commit', head);
  return pr;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, name, ...args] = process.argv.slice(2);
  const root = process.cwd();
  if (mode === 'fleet') {
    const main = mainRevision(root, owner);
    if (main !== (process.env.AOS_FLEET_EVENT_REVISION ?? process.env.GITHUB_SHA)) {
      console.log('Owner main moved; a newer push or scheduled reconciliation will handle it');
      output({ revision: main, repositories: '[]', hasTargets: 'false' });
      process.exit(0);
    }
    const { target } = protectedRevision(root);
    const enrolled = String(process.env.AOS_FLEET_PIN_REPOSITORIES ?? '').split(/[,\s]+/u).filter(Boolean);
    if (!enrolled.length || new Set(enrolled).size !== enrolled.length) {
      throw new Error('Publisher requires a nonempty, unique list of enrolled repositories');
    }
    for (const repository of enrolled) requireTarget(repository);
    if (name && !enrolled.includes(name)) throw new Error('Requested repository is outside the App enrollment');
    const requested = name ? [name] : enrolled;
    const full = process.env.AOS_FLEET_FULL_RECONCILE === 'true';
    if (command(root, 'git', 'rev-parse', 'HEAD') !== target) throw new Error('Fleet checkout differs from protected owner revision');
    const decisions = full ? requested.map(repository => ({ name: repository, prepare: true, reason: 'full-reconciliation' }))
      : selectChangedConsumers(requested, root, target, (operation, value) => fleetObservation(root, target, operation, value));
    const repositories = decisions.filter(row => row.prepare).map(row => row.name);
    console.log(JSON.stringify({ target, decisions }));
    output({ revision: target, repositories: JSON.stringify(repositories), hasTargets: String(repositories.length > 0) });
  } else if (mode === 'project-sheets') {
    const result = prepareConsumer(root, 'agentic-sheets', name, true);
    output(result);
  } else if (mode === 'prepare') {
    const result = prepareConsumer(root, name, args[0]);
    output(result);
    console.log(JSON.stringify({ repository: name, ...result }));
  } else if (mode === 'publish') {
    const [app, target, base, tree] = args;
    console.log(publishConsumer(root, realpathSync(new URL('..', import.meta.url)), name, app, target, base, tree));
  } else {
    throw new Error('Expected fleet, project-sheets, prepare or publish');
  }
}
