import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkChangedDesignStyles, designTokenOverrides, verifyGeneratedCss } from '../lib/design-token-overrides.mjs';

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
    '--agentic-base-border', '--product-gap'])
    assert.deepEqual(designTokenOverrides(`:root { ${name}: 1px }`), [], name);
  assert.deepEqual(designTokenOverrides('.report { color: var(--agentic-text-subtle) }'), []);
});

test('a shared component keeps its look in a consumer, while layout and product classes stay free', () => {
  for (const selector of ['.agentic-action', '.agentic-field-error', '.agentic-switch', '.agentic-notice-title', '.page .agentic-region-message',
    '.agentic-progress', '.agentic-status', '.agentic-dialog-shell__title', '.agentic-panel-main--collapsed', '.agentic-toolbar-item',
    '.agentic-form-controls input'])
    assert.equal(designTokenOverrides(`${selector} { padding: 0 }`).length, 1, selector);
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
