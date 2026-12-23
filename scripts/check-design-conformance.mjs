// Read-only fleet design-token conformance gate. Reads committed Git blobs; never executes consumer code.
// Proves single-owner reuse, upstream owner-byte authenticity, unified-release alignment (or registered
// value-equivalent skew), central intent-palette derivation, and indirect-consumer boundaries.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { designTokenOverrides } from './check-design-token-overrides.mjs';

const ownerId = 'github.com/huijoohwee/agentic-design-system';
const oid = /^[0-9a-f]{40}$/u;
const sha256 = /^[0-9a-f]{64}$/u;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const need = (condition, label) => { if (!condition) throw new Error(label); };
const repoName = repository => repository.split('/').pop();

function exactKeys(value, keys, label) {
  need(value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).sort().join(',') === [...keys].sort().join(','), `${label} fields`);
}

// CI-safe self-check: runs without sibling checkouts.
export function validateMatrix(matrix) {
  exactKeys(matrix, ['schema', 'owner', 'designSystemOwner', 'alignment', 'consumers'], 'matrix root');
  need(matrix.schema === 'agentic-os/design-consumer-matrix/v1', 'matrix schema');
  need(matrix.owner === 'github.com/huijoohwee/agentic-os', 'matrix owner');
  need(matrix.designSystemOwner === ownerId, 'matrix design-system owner');
  const alignment = matrix.alignment;
  exactKeys(alignment, ['policy', 'targetRevision', 'sharedUiSourceSha256', 'sharedUiProjectionSha256', 'convergence', 'note'], 'alignment');
  need(alignment.policy === 'unified-release-with-bounded-value-equivalent-skew', 'alignment policy');
  need(oid.test(alignment.targetRevision), 'alignment target revision');
  for (const key of ['sharedUiSourceSha256', 'sharedUiProjectionSha256'])
    need(/^sha256:[0-9a-f]{64}$/u.test(alignment[key]), `alignment ${key}`);
  need(alignment.convergence === 'next-design-system-release', 'alignment convergence bound');
  need(Array.isArray(matrix.consumers) && matrix.consumers.length > 0, 'matrix consumers');
  const seen = new Set();
  for (const consumer of matrix.consumers) {
    need(!seen.has(consumer.repository), `duplicate consumer ${consumer.repository}`);
    seen.add(consumer.repository);
    need(consumer.repository.startsWith('github.com/huijoohwee/'), `consumer owner ${consumer.repository}`);
    if (consumer.kind === 'headless') {
      exactKeys(consumer, ['repository', 'kind'], 'headless ' + consumer.repository);
    } else if (consumer.kind === 'indirect') {
      exactKeys(consumer, ['repository', 'kind', 'via', 'consumptionPath', 'consumptionMarker', 'legacyStylesheet', 'ownedStylesheets'], `indirect ${consumer.repository}`);
      need(consumer.via.startsWith('github.com/huijoohwee/'), 'indirect via owner');
      const legacy = consumer.legacyStylesheet;
      exactKeys(legacy, ['path', 'active', 'reachabilityEvidence'], 'legacy stylesheet');
      need(legacy.active === false && typeof legacy.reachabilityEvidence === 'string' && legacy.reachabilityEvidence.trim(), 'legacy stylesheet must be inactive with reachability evidence');
    } else {
      exactKeys(consumer, ['repository', 'kind', 'pinPath', 'registryRevision', 'alignment', 'sharedUiProjectionPath', 'ownedStylesheets', ...(consumer.intentPalette ? ['intentPalette'] : []), ...(consumer.deliveredCss ? ['deliveredCss'] : []), ...(consumer.projectedCss ? ['projectedCss'] : []), ...(consumer.generatedCss ? ['generatedCss'] : []), ...(consumer.sharedTheme ? ['sharedTheme'] : []), ...(consumer.embeddedProjection ? ['embeddedProjection'] : [])], `consumer ${consumer.repository}`);
      need(['installed-package', 'vendored-pin', 'exact-snapshot'].includes(consumer.kind), `consumer kind ${consumer.kind}`);
      need(oid.test(consumer.registryRevision), `consumer registry revision ${consumer.repository}`);
      need(consumer.alignment === 'value-equivalent-skew' || consumer.alignment === 'aligned', `consumer alignment ${consumer.repository}`);
      need(consumer.sharedUiProjectionPath === 'site/vendor/shared-ui-profile.css', `consumer projection path ${consumer.repository}`);
      need(Array.isArray(consumer.ownedStylesheets), `consumer owned stylesheets ${consumer.repository}`);
      if (consumer.embeddedProjection) {
        const p = consumer.embeddedProjection;
        exactKeys(p, ['repository', 'pinPath', 'directory', 'manifest', 'revision', 'manifestSha256'], 'embedded projection');
        need(/^github\.com\/huijoohwee\/[a-z0-9-]+$/u.test(p.repository)
          && /^[\w/-]+\.json$/u.test(p.pinPath) && /^[\w/-]+$/u.test(p.directory)
          && p.manifest === 'artifact-manifest.json' && oid.test(p.revision ?? '') && sha256.test(p.manifestSha256 ?? '')
          && ![p.pinPath, p.directory].some(x => x.split('/').includes('..')),
        'embedded projection paths');
      }
      if (consumer.sharedTheme) {
        exactKeys(consumer.sharedTheme, ['path', 'specifier'], 'shared theme');
        const { path, specifier } = consumer.sharedTheme;
        const relative = /^\.\/[a-z0-9-]+\.css$/u.test(specifier)
          && consumer.deliveredCss?.[path.slice(0, path.lastIndexOf('/') + 1) + specifier.slice(2)] === 'site/graph-theme.css';
        need(consumer.ownedStylesheets.includes(path)
          && (/^agentic-design-system\/[a-z0-9-]+\.css$/u.test(specifier) || relative), 'shared theme binding');
      }
      for (const [local, source] of Object.entries(consumer.deliveredCss ?? {})) {
        need(/^[\w./-]+\.css$/u.test(local) && /^site\/[\w./-]+\.css$/u.test(source), 'delivered CSS paths');
      }
      for (const [local, source] of Object.entries(consumer.projectedCss ?? {})) {
        need(/^[\w./-]+\.css$/u.test(local) && /^[\w./-]+\.css$/u.test(source) && local !== source, 'projected CSS paths');
      }
      for (const [local, rule] of Object.entries(consumer.generatedCss ?? {})) {
        exactKeys(rule, ['manifest', 'schema', 'output', 'profile', ...(rule.external ? ['external', 'sourceProfile'] : []), ...(rule.prefix ? ['prefix'] : [])], 'generated CSS rule');
        const safe = path => typeof path === 'string' && /^[\w./-]+$/u.test(path) && !path.startsWith('/') && !path.split('/').includes('..');
        need(safe(local) && local.endsWith('.css') && safe(rule.manifest) && rule.manifest.endsWith('.json')
          && safe(rule.output) && rule.output.endsWith('.css') && typeof rule.schema === 'string'
          && Object.hasOwn(consumer.deliveredCss ?? {}, rule.profile)
          && (!rule.external || rule.external === true && safe(rule.sourceProfile))
          && (!rule.prefix || rule.prefix === true), 'generated CSS binding');
      }
      if (consumer.intentPalette) {
        exactKeys(consumer.intentPalette, ['ownerPath', 'projectionPath', 'pinPath', 'derivationPath', 'forbiddenLiteral'], 'intent palette');
        need(consumer.intentPalette.ownerPath === 'site/ui-intent-palette.json', 'intent palette owner path');
      }
    }
  }
  return matrix;
}

function snapshot(path) {
  const git = (...args) => execFileSync('git', ['-C', path, ...args], { maxBuffer: 500000 });
  const head = git('rev-parse', '--verify', 'HEAD^{commit}').toString().trim();
  const blob = (file, revision = head) => {
    need(oid.test(revision), `Invalid revision for ${file}`);
    return git('show', `${revision}:${file}`);
  };
  const files = () => git('ls-tree', '-rz', '--name-only', head).toString().split('\0').filter(Boolean);
  const protectedHead = () => git('rev-parse', '--verify', 'refs/remotes/origin/main^{commit}').toString().trim();
  return { head, blob, files, protectedHead, text: file => blob(file).toString(), json: file => JSON.parse(blob(file)) };
}

// Verify a pin's declared digests against authentic owner bytes at the pinned revisions.
export function checkOwnerAuthenticity(owner, { sourceRevision, sourceSha256, sourcePath, registryRevision, projectionSha256, projectionPath }, label) {
  need(/^sha256:[0-9a-f]{64}$/u.test(sourceSha256) && /^sha256:[0-9a-f]{64}$/u.test(projectionSha256), `${label} digest format`);
  const source = owner.blob(sourcePath, sourceRevision);
  need(`sha256:${digest(source)}` === sourceSha256, `${label} source differs from pinned owner bytes`);
  const projection = owner.blob(projectionPath, registryRevision);
  need(`sha256:${digest(projection)}` === projectionSha256, `${label} projection differs from pinned owner bytes`);
  return projection;
}

export function checkValueEquivalence(projectionDigest, targetProjectionSha256, label) {
  need(projectionDigest === targetProjectionSha256, `${label} delivered shared-ui values drift from the alignment target`);
}

// The menu description badge is an independent, additive owner rule. Every
// existing shared control rule must remain byte-identical across the releases.
export function sameSharedControls(left, right) {
  if (left.equals(right)) return true;
  const rule = /^\.agentic-menu-section-description \{[^{}]*\}\n/gmu;
  const a = left.toString(), b = right.toString();
  const ar = [...a.matchAll(rule)], br = [...b.matchAll(rule)];
  if (ar.length + br.length !== 1) return false;
  return a.replace(rule, '') === b.replace(rule, '');
}

// The collection card preview is an independent addition published by the
// Design System. Bind the exact upstream addition so other changes fail closed.
function sameCollectionLayout(target, current) {
  if (target.equals(current)) return true;
  return current.subarray(0, target.length).equals(target)
    && `sha256:${digest(current.subarray(target.length))}` === 'sha256:40087385b92f049b5fc0775d2306597a3bd4a2f45cce0648fc78135bab0bf678';
}

function checkEmbeddedProjection(consumer, entry, upstream, label) {
  const p = entry.embeddedProjection, pin = consumer.json(p.pinPath);
  need(pin.repository === p.repository.replace('github.com/', '') && pin.revision === p.revision
    && pin.manifestSha256 === p.manifestSha256, `${label} embedded owner pin`);
  const manifestPath = `${p.directory}/${p.manifest}`;
  const bytes = upstream.blob(manifestPath, pin.revision);
  need(digest(bytes) === pin.manifestSha256 && consumer.blob(manifestPath).equals(bytes), `${label} embedded manifest drift`);
  const manifest = JSON.parse(bytes);
  need(manifest.schema === 'sheets/artifact/v1' && manifest.designSystem.revision === entry.registryRevision
    && Array.isArray(manifest.files), `${label} embedded control revision`);
  for (const file of manifest.files) {
    need(/^[\w.-]+$/u.test(file.path) && file.path !== '.' && file.path !== '..', `${label} embedded file path`);
    const path = `${p.directory}/${file.path}`, source = upstream.blob(path, pin.revision);
    need(source.length === file.bytes && digest(source) === file.sha256 && consumer.blob(path).equals(source),
      `${label} embedded file drift: ${file.path}`);
  }
}

function sameOwnerProfile(owner, revision, target, projection) {
  return owner.blob('site/tokens/shared-ui-profile.json', revision)
    .equals(owner.blob('site/tokens/shared-ui-profile.json', target.targetRevision))
    && sameSharedControls(projection, owner.blob('site/vendor/shared-ui-profile.css', target.targetRevision));
}

// Central intent palette must be derived from pinned owner bytes, never re-authored locally.
export function checkPaletteDerivation(owner, consumer, palette, targetRevision, label) {
  const pin = consumer.json(palette.pinPath);
  need(pin.owner === ownerId, `${label} palette owner`);
  need(oid.test(pin.sourceRevision ?? ''), `${label} palette source revision`);
  const ownerBytes = owner.blob(palette.ownerPath, pin.sourceRevision);
  need(`sha256:${digest(ownerBytes)}` === pin.sourceSha256, `${label} palette pin drift`);
  need(ownerBytes.equals(owner.blob(palette.ownerPath, targetRevision)), `${label} palette differs from the alignment target`);
  const projection = consumer.blob(palette.projectionPath);
  need(projection.equals(ownerBytes), `${label} vendored palette differs from owner bytes`);
  const derivation = consumer.text(palette.derivationPath);
  need(!derivation.includes(palette.forbiddenLiteral), `${label} re-authors central intent values locally`);
  need(/ui-intent-palette/u.test(derivation), `${label} must derive from the central palette projection`);
}

export function checkIndirectConsumption(consumer, entry, label) {
  need(consumer.text(entry.consumptionPath).includes(entry.consumptionMarker), `${label} must consume verified Graph output`);
  const legacy = entry.legacyStylesheet;
  const files = execFileSync('git', ['-C', consumer.path, 'ls-tree', '-r', '--name-only', consumer.head, 'web/'], { maxBuffer: 500000 })
    .toString().split('\n').filter(file => /\.(html|mjs|js)$/u.test(file));
  for (const file of files) {
    need(!consumer.text(file).includes(legacy.path.split('/').pop()), `${label} legacy stylesheet ${legacy.path} is reachable from ${file}`);
  }
}

export function checkNoCentralOverrides(consumer, files, centralVars, label) {
  for (const file of files) {
    const findings = designTokenOverrides(consumer.text(file), centralVars);
    need(!findings.length, `${label} ${findings.join(', ')} in ${file}`);
  }
}

const sharedAssets = [
  'site/vendor/shared-ui-profile.css', 'site/vendor/typography.css', 'site/toolbar.css',
  'site/floating-panel.css', 'site/panels.css', 'site/panel-section.css',
  'site/collection-layout.css', 'site/popover-surface.css', 'site/calendar.css',
];

function checkConsumer({consumer, entry, matrix, owner, target, targetAssets, centralVars, embeddedOwner, label}) {
  if (entry.kind === 'headless') {
    need(!consumer.files().some(file => /\.(?:css|scss|sass|less|html|tsx|jsx|vue|svelte)$/iu.test(file)),
      `${label} has a browser surface and needs a Design System binding`);
    return;
  }
  if (entry.kind === 'indirect') {
    checkIndirectConsumption(consumer, entry, label);
    checkNoCentralOverrides(consumer, entry.ownedStylesheets, centralVars, label);
    return;
  }
  let revision, projection;
  if (entry.kind === 'installed-package') {
    const manifest = consumer.json(entry.pinPath);
    const spec = manifest.dependencies?.['agentic-design-system'] ?? manifest.devDependencies?.['agentic-design-system'] ?? '';
    const repo = matrix.designSystemOwner.replace('github.com/', '');
    revision = spec.match(/[#/]([a-f0-9]{40})$/u)?.[1];
    need(spec === `github:${repo}#${revision}` || spec === `https://codeload.github.com/${repo}/tar.gz/${revision}`,
      `${label} installed package pin is not an exact owner revision`);
  } else if (entry.kind === 'exact-snapshot') {
    revision = consumer.json(entry.pinPath)[repoName(matrix.designSystemOwner)];
  } else {
    const pin = consumer.json(entry.pinPath).profile;
    need(pin.owner === ownerId && pin.sourcePath === 'site/tokens/shared-ui-profile.json'
      && pin.projectionPath === entry.sharedUiProjectionPath, `${label} shared UI pin owner or path drift`);
    revision = pin.registryRevision;
    projection = checkOwnerAuthenticity(owner, {
      sourceRevision: pin.sourceRevision, sourceSha256: pin.sourceSha256, sourcePath: pin.sourcePath,
      registryRevision: revision, projectionSha256: pin.projectionSha256, projectionPath: pin.projectionPath,
    }, label);
  }
  need(oid.test(revision ?? '') && revision === entry.registryRevision, `${label} Design System pin drift at ${entry.pinPath}: ${revision ?? 'missing'}`);
  projection ??= owner.blob(entry.sharedUiProjectionPath, revision);
  if (entry.alignment === 'value-equivalent-skew') {
    need(sameOwnerProfile(owner, revision, target, projection), `${label} delivered shared-ui values drift from the alignment target`);
  } else {
    checkValueEquivalence(`sha256:${digest(projection)}`, target.sharedUiProjectionSha256, label);
  }
  if (entry.alignment === 'aligned') {
    need(revision === target.targetRevision, `${label} must use the aligned Design System revision`);
  } else {
    const stale = [...targetAssets].filter(([path, bytes]) => path !== entry.sharedUiProjectionPath
      && !bytes.equals(owner.blob(path, revision))).map(([path]) => path);
    need(!stale.length, `${label} has stale shared assets: ${stale.join(', ')}`);
  }
  if (entry.intentPalette) checkPaletteDerivation(owner, consumer, entry.intentPalette, target.targetRevision, label);
  if (entry.embeddedProjection) checkEmbeddedProjection(consumer, entry, embeddedOwner, label);
  const altered = Object.entries(entry.deliveredCss ?? {}).filter(([local, source]) => {
    const expected = targetAssets.get(source) ?? owner.blob(source, target.targetRevision);
    return !consumer.blob(local).equals(expected) || !owner.blob(source, revision).equals(expected);
  })
    .map(([local]) => local);
  need(!altered.length, `${label} ships stale or altered Design System CSS: ${altered.join(', ')}`);
  if (entry.projectedCss) {
    const present = new Set(consumer.files());
    const drifted = Object.entries(entry.projectedCss)
      .filter(([local, source]) => present.has(local) && (!present.has(source) || !consumer.blob(local).equals(consumer.blob(source))))
      .map(([local]) => local);
    need(!drifted.length, `${label} ships drifted projected CSS: ${drifted.join(', ')}`);
  }
  checkNoCentralOverrides(consumer, entry.ownedStylesheets, centralVars, label);
}

export function checkDesignConformance(workspace, overrides = {}) {
  const os = snapshot(overrides['agentic-os'] ?? join(workspace, 'agentic-os'));
  const matrix = validateMatrix(os.json('catalog/design-consumer-matrix.json'));
  const owner = snapshot(overrides['agentic-design-system'] ?? join(workspace, 'agentic-design-system'));
  const target = matrix.alignment;
  // The target release must itself carry the declared shared-ui source and projection bytes.
  need(`sha256:${digest(owner.blob('site/tokens/shared-ui-profile.json', target.targetRevision))}` === target.sharedUiSourceSha256, 'target shared-ui source drift');
  const targetProjection = owner.blob('site/vendor/shared-ui-profile.css', target.targetRevision);
  need(`sha256:${digest(targetProjection)}` === target.sharedUiProjectionSha256, 'target shared-ui projection drift');
  const centralVars = new Set(JSON.parse(owner.blob('site/tokens/shared-ui-profile.json', target.targetRevision).toString()).tokens.map(token => token.cssVar));
  const targetAssets = new Map(sharedAssets.map(path => [path, owner.blob(path, target.targetRevision)]));
  const currentOwner = owner.protectedHead();
  const moved = [...targetAssets].filter(([file, bytes]) => {
    if (file === 'site/vendor/shared-ui-profile.css') return !sameOwnerProfile(owner, currentOwner, target, owner.blob(file, currentOwner));
    if (file === 'site/collection-layout.css') return !sameCollectionLayout(bytes, owner.blob(file, currentOwner));
    return !bytes.equals(owner.blob(file, currentOwner));
  }).map(([file]) => file);
  const revisions = { 'agentic-os': os.head, 'agentic-design-system': currentOwner };
  const checked = [], failures = [];
  if (moved.length) failures.push({ consumer: 'agentic-design-system', reason: 'Alignment target has stale shared CSS: ' + moved.join(', ') });
  for (const entry of matrix.consumers) {
    const name = repoName(entry.repository);
    try {
      const path = overrides[name] ?? join(workspace, name);
      const consumer = { ...snapshot(path), path };
      revisions[name] = consumer.head;
      const upstreamName = entry.embeddedProjection && repoName(entry.embeddedProjection.repository);
      const embeddedOwner = upstreamName && snapshot(overrides[upstreamName] ?? join(workspace, upstreamName));
      checkConsumer({consumer, entry, matrix, owner, target, targetAssets, centralVars, embeddedOwner, label: name});
      checked.push({ consumer: name, kind: entry.kind, alignment: entry.alignment });
    } catch (error) {
      failures.push({ consumer: name, reason: error.message });
    }
  }
  return { scope: 'committed design-token conformance', revisions, consumers: checked, failures };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [workspace, ...args] = process.argv.slice(2);
  if (!workspace) { need(false, 'Usage: node scripts/check-design-conformance.mjs WORKSPACE [repo=checkout ...]'); }
  if (workspace === '--self-check') {
    const os = snapshot(resolve('.'));
    validateMatrix(os.json('catalog/design-consumer-matrix.json'));
    console.log('PASS design-consumer-matrix-self-check · matrix schema, alignment policy and consumer inventory are well-formed.');
  } else {
    const overrides = {};
    for (const arg of args) {
      const key = arg.slice(0, arg.indexOf('=')), path = arg.slice(arg.indexOf('=') + 1);
      need(path && !Object.hasOwn(overrides, key), `Invalid checkout binding: ${key}`);
      overrides[key] = resolve(path);
    }
    const report = checkDesignConformance(resolve(workspace), overrides);
    console.log(JSON.stringify(report, null, 2));
    if (report.failures.length) process.exitCode = 1;
  }
}
