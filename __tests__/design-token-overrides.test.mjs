import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkChangedDesignStyles, designTokenOverrides, verifyEmbeddedCss, verifyGeneratedCss } from '../lib/design-token-overrides.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
test('generated CSS binds its output and tracked inputs to the registered profile', () => {
  const profile = Buffer.from(':root{--agentic-panel-gap:12px}');
  const source = Buffer.from('export const value = 1');
  const css = Buffer.concat([profile, Buffer.from('.content{color:inherit}')]);
  const input = (path, bytes) => ({ path, bytes: bytes.length, sha256: digest(bytes) });
  const manifest = { schema: 'test/v1', inputs: [input('profile.css', profile), input('source.js', source)],
    outputs: [input('view.css', css)] };
  const rule = { schema: 'test/v1', manifest: 'manifest.json', output: 'view.css', profile: 'profile.css' };
  const files = { 'profile.css': profile, 'source.js': source, 'manifest.json': Buffer.from(JSON.stringify(manifest)) };
  const read = path => files[path];
  assert.equal(verifyGeneratedCss(rule, css, read), true);
  assert.equal(verifyGeneratedCss(rule, Buffer.concat([css, Buffer.from('changed')]), read), false);
  files['source.js'] = Buffer.from('changed');
  assert.equal(verifyGeneratedCss(rule, css, read), false);
  files['source.js'] = source;
  files['profile.css'] = Buffer.from('changed');
  assert.equal(verifyGeneratedCss(rule, css, read), false);
});

test('external generated CSS requires a clean revision and matching shared profile', () => {
  const profile = Buffer.from('shared profile'), css = Buffer.from('compiled stylesheet');
  const manifest = { schema: 'external/v1', sourceRevision: 'a'.repeat(40), sourceDirty: false,
    inputs: [{ path: 'owner/profile.css', bytes: profile.length, sha256: digest(profile) }],
    outputs: [{ path: 'view.css', bytes: css.length, sha256: digest(css) }] };
  const rule = { schema: 'external/v1', manifest: 'manifest.json', output: 'view.css',
    profile: 'profile.css', sourceProfile: 'owner/profile.css', external: true };
  const read = path => path === 'profile.css' ? profile : Buffer.from(JSON.stringify(manifest));
  assert.equal(verifyGeneratedCss(rule, css, read), true);
  manifest.sourceDirty = true;
  assert.equal(verifyGeneratedCss(rule, css, read), false);
  manifest.sourceDirty = false;
  assert.equal(verifyGeneratedCss({ ...rule, prefix: true }, css, read), false);
});

test('every shared custom property belongs to the owner, including ones that do not exist yet', () => {
  for (const name of ['control-track', 'action-solid', 'text-subtle', 'intent-danger-text', 'status-pink-bg', 'heading-weight', 'added-next-year'])
    assert.equal(designTokenOverrides(`:root { --agentic-${name}: 1px }`).length, 1, name);
  // A host supplies geometry inputs, and Base owns its data-view theme.
  for (const name of ['--agentic-section-offset', '--agentic-table-frame-max-block-size', '--agentic-floating-panel-bottom-offset',
    '--agentic-widget-card-padding', '--agentic-base-border', '--product-gap'])
    assert.deepEqual(designTokenOverrides(`:root { ${name}: 1px }`), [], name);
  assert.deepEqual(designTokenOverrides('.report { color: var(--agentic-text-subtle) }'), []);
  assert.deepEqual(designTokenOverrides('/* --agentic-text-subtle: red */ .report { gap: 1px }'), []);
  assert.match(designTokenOverrides(String.raw`:root { --agentic-\74 ext-subtle: red }`)[0], /redeclares centrally owned --agentic-text-subtle/u, 'an escape does not hide a name');
});

test('a shared component keeps its look in a consumer, while layout and product classes stay free', () => {
  for (const selector of ['.agentic-action', '.agentic-field-error', '.agentic-switch', '.agentic-notice-title', '.page .agentic-region-message',
    '.agentic-progress', '.agentic-status', '.agentic-dialog-shell__title', '.agentic-panel-main--collapsed', '.agentic-toolbar-item',
    '.agentic-form-controls input', '.agentic-ribbon-group', '.agentic-fill-handle', '.agentic-grid-filter', '.agentic-row-resize-handle', '.agentic-zoom-control', '.agentic-review-bar', '.agentic-document-page', '.agentic-slide-bar', '.agentic-slide-show', '.agentic-slide-stage'])
    assert.equal(designTokenOverrides(`${selector} { padding: 0 }`).length, 1, selector);
  assert.equal(designTokenOverrides('@media screen { .agentic-popover-surface { border-width: 5px } }').length, 1);
  for (const css of ['.agentic-action { grid-column: 2 }', '.agentic-formula-bar { color: red }', '.agentic-codebase { color: red }',
    '.agentic-table-setup { padding: 0 }', '.agentic-dashboard-cell .price { color: red }',
    '.report:not(.agentic-notice) { color: red }'])
    assert.deepEqual(designTokenOverrides(css), [], css);
});

test('an exact copy of an owner stylesheet passes at any path, and an edited copy does not', t => {
  const root = mkdtempSync(join(tmpdir(), 'owner-copy-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (cwd, args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', ...args]);
  const commit = css => {
    writeFileSync(join(root, 'copied.css'), css);
    git(root, ['add', '-A']);
    git(root, ['commit', '-qm', 'candidate']);
    return git(root, ['rev-parse', 'HEAD']).toString().trim();
  };
  git(root, ['init', '-q', '-b', 'main']);
  const repository = 'github.com/huijoohwee/consumer', designSystemOwner = 'github.com/huijoohwee/agentic-design-system';
  const base = commit('.report { display: grid }'), owned = commit('.agentic-notice { color: inherit }');
  const blob = git(root, ['rev-parse', 'HEAD:copied.css']).toString().trim();
  const check = (revision, ownerAssets, consumer) => checkChangedDesignStyles({ repository, root, revision, base, git, ownerAssets,
    matrix: { designSystemOwner, consumers: [{ repository, kind: 'vendored-pin', ...consumer }] } });
  const published = [['agentic-design-system', 'site/feedback.css', blob]];
  check(owned, published);
  check(owned, published, { ownedStylesheets: ['copied.css'] });
  assert.throws(() => check(owned, []), /redefines a shared surface in \.agentic-notice/u);
  assert.throws(() => check(owned, [['another-owner', 'site/feedback.css', blob]]), /redefines a shared surface/u);
  assert.throws(() => check(commit('.agentic-notice { color: red }'), published), /redefines a shared surface/u);
});

test('embedded files must match the registered owner manifest', () => {
  const hash = value => createHash('sha256').update(value).digest('hex');
  const css = Buffer.from('.agentic-tree-row { padding: 1px; }\n');
  const binary = Buffer.from([0, 255, 128, 1]);
  const manifest = Buffer.from(JSON.stringify({schema:'sheets/artifact/v1', files:[{path:'tree.css',bytes:css.length,sha256:hash(css)},
      {path:'tree.css.gz',bytes:binary.length,sha256:hash(binary)}]}));
  const p = {repository:'github.com/huijoohwee/agentic-sheets',pinPath:'sheets/owner.json',
    directory:'sheets/dist',manifest:'artifact-manifest.json',revision:'release',manifestSha256:hash(manifest)};
  const entry = {embeddedProjection:p};
  const files = {'sheets/owner.json':Buffer.from(JSON.stringify({repository:'huijoohwee/agentic-sheets',
    revision:'release',manifestSha256:hash(manifest)})), 'sheets/dist/artifact-manifest.json':manifest, 'sheets/dist/tree.css':css,
    'sheets/dist/tree.css.gz':binary};
  const blob = path => files[path];
  assert.equal(verifyEmbeddedCss('sheets/dist/tree.css', entry, blob), true);
  assert.equal(verifyEmbeddedCss('sheets/dist/tree.css.gz', entry, blob), true);
  files['sheets/dist/tree.css.gz'] = Buffer.from([0, 255, 128, 2]);
  assert.throws(() => verifyEmbeddedCss('sheets/dist/tree.css.gz', entry, blob), /invalid embedded owner artifact/u);
  assert.equal(verifyEmbeddedCss('other.css', entry, blob), false);
  files['sheets/dist/tree.css'] = Buffer.from('altered');
  assert.throws(() => verifyEmbeddedCss('sheets/dist/tree.css', entry, blob), /invalid embedded owner artifact/u);
  p.revision = 'different';
  assert.throws(() => verifyEmbeddedCss('sheets/dist/tree.css', entry, blob), /invalid embedded owner artifact/u);
});

test('the design catalog registers how products use the Design System, not which version', () => {
  const { schema, owner, designSystemOwner, consumers, ...rest } = JSON.parse(readFileSync(new URL('../catalog/design-consumer-matrix.json', import.meta.url), 'utf8'));
  assert.deepEqual([schema, owner, designSystemOwner, rest], ['agentic-os/design-consumer-matrix/v2', 'github.com/huijoohwee/agentic-os',
    'github.com/huijoohwee/agentic-design-system', {}]);
  assert.equal(new Set(consumers.map(({ repository }) => repository)).size, consumers.length);
  const known = new Set(['repository', 'kind', 'ownedStylesheets', 'deliveredCss', 'generatedCss', 'projectedCss', 'sharedTheme', 'embeddedProjection',
    'intentPalette', 'consumptionPath', 'consumptionMarker']);
  const local = path => /^[\w./-]+$/u.test(path) && !path.startsWith('/') && !path.split('/').includes('..');
  for (const { embeddedProjection, ...consumer } of consumers) {
    const { repository, kind, ownedStylesheets = [], deliveredCss = {}, generatedCss = {}, projectedCss = {}, sharedTheme } = consumer;
    assert.match(repository, /^github\.com\/huijoohwee\/[a-z0-9-]+$/u);
    assert.ok(['installed-package', 'vendored-pin', 'exact-snapshot', 'indirect', 'headless'].includes(kind), repository);
    assert.deepEqual(Object.keys(consumer).filter(key => !known.has(key)), [], repository);
    // Each product's own pins and the owner catalog hold the versions, and automation moves both.
    assert.doesNotMatch(JSON.stringify(consumer), /[0-9a-f]{40}/u, repository);
    for (const path of [...ownedStylesheets, ...Object.entries({ ...deliveredCss, ...projectedCss }).flat(), ...Object.keys(generatedCss)])
      assert.ok(local(path) && path.endsWith('.css'), path);
    for (const source of Object.values(deliveredCss)) assert.match(source, /^site\//u);
    for (const rule of Object.values(generatedCss)) assert.ok(rule.profile in deliveredCss, `${repository} generates from an unregistered profile`);
    if (sharedTheme) {
      const { path, specifier } = sharedTheme;
      assert.ok(ownedStylesheets.includes(path), path);
      // A relative import has to reach a registered owner copy.
      if (specifier.startsWith('./')) assert.equal(deliveredCss[path.replace(/[^/]+$/u, specifier.slice(2))], 'site/graph-theme.css');
      else assert.match(specifier, /^agentic-design-system\/[a-z0-9-]+\.css$/u);
    }
    if (embeddedProjection) assert.ok(local(embeddedProjection.directory) && /^[0-9a-f]{64}$/u.test(embeddedProjection.manifestSha256), repository);
  }
});
