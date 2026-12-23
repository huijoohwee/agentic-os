import test from 'node:test';
import assert from 'node:assert/strict';
import { sameSharedControls } from '../scripts/check-design-conformance.mjs';
import { verifyEmbeddedCss } from '../lib/design-token-overrides.mjs';
import { createHash } from 'node:crypto';

const base = Buffer.from('.agentic-tree-row { padding: 1px; }\n');
const badge = '.agentic-menu-section-description { color: gray; }\n';
const withBadge = Buffer.from(base.toString() + badge);

test('only an independent menu description addition preserves shared controls', () => {
  assert.equal(sameSharedControls(base, base), true);
  assert.equal(sameSharedControls(base, withBadge), true);
  assert.equal(sameSharedControls(withBadge, base), true);
  assert.equal(sameSharedControls(base, Buffer.from(base + '.agentic-tree-row:hover { color: red; }\n')), false);
  assert.equal(sameSharedControls(withBadge, Buffer.from(base + badge.replace('gray', 'red'))), false);
  assert.equal(sameSharedControls(base, Buffer.from(base + badge + badge)), false);
  assert.equal(sameSharedControls(base, Buffer.from(base + '.agentic-menu-section-description { .child { color: red; } }\n')), false);
});

test('embedded files must match the registered owner manifest', () => {
  const hash = value => createHash('sha256').update(value).digest('hex');
  const css = Buffer.from('.agentic-tree-row { padding: 1px; }\n');
  const binary = Buffer.from([0, 255, 128, 1]);
  const manifest = Buffer.from(JSON.stringify({schema:'sheets/artifact/v1',
    designSystem:{revision:'controls'}, files:[{path:'tree.css',bytes:css.length,sha256:hash(css)},
      {path:'tree.css.gz',bytes:binary.length,sha256:hash(binary)}]}));
  const p = {repository:'github.com/huijoohwee/agentic-sheets',pinPath:'sheets/owner.json',
    directory:'sheets/dist',manifest:'artifact-manifest.json',revision:'release',manifestSha256:hash(manifest)};
  const entry = {embeddedProjection:p,registryRevision:'controls'};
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
