import test from 'node:test';
import assert from 'node:assert/strict';
import { sameSharedControls } from '../scripts/check-design-conformance.mjs';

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
