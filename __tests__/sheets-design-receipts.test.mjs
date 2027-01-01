import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { reconcileProjectionReceipts } from '../scripts/promote-consumer-pin.mjs';
import { verifyPaths } from '../scripts/prepare-sheets-pin-projection.mjs';

const digest = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
const older = 'a'.repeat(40), prior = 'b'.repeat(40), target = 'c'.repeat(40);
const pinFile = 'design/shared-ui-profile.pin.json';

function setup({ panel = 'old', notices = 'notices', nextNotices = 'notices' } = {}) {
  const before = { 'design/shared-ui-profile.css': 'profile', 'design/panel.css': 'old' };
  const after = { ...before, 'design/panel.css': 'new' };
  const owner = { 'site/profile.json': 'tokens', 'site/profile.css': 'profile', 'site/panel.css': 'new', 'site/NOTICES.txt': nextNotices };
  const asset = (sourcePath, bytes) => ({ sourcePath, sha256: digest(bytes), registryRevision: older });
  const receipt = { schema: 'agentic-design-system/consumer-pin/v1',
    profile: { owner: 'github.com/huijoohwee/design', sourceRevision: older, registryRevision: older, sourcePath: 'site/profile.json',
      sourceSha256: digest('tokens'), projectionPath: 'site/profile.css', projectionSha256: digest('profile') },
    metrics: { rowHeight: 38 }, panelStyles: asset('site/panel.css', panel), notices: asset('site/NOTICES.txt', notices) };
  const row = source => ({ owner: 'design', source, pin: target });
  return { projections: { 'design/shared-ui-profile.css': row('site/profile.css'), 'design/panel.css': row('site/panel.css') },
    changes: [{ name: 'design', prior, target }], files: [pinFile], readReceipt: () => JSON.stringify(receipt),
    previous: file => Buffer.from(before[file]), prepared: file => Buffer.from(after[file]),
    readOwnerBlob: (_owner, _revision, path) => Buffer.from(owner[path]), isOwnerAncestor: () => true };
}

test('files listed in a profile receipt advance with their refreshed bytes', () => {
  const result = JSON.parse(reconcileProjectionReceipts(setup()).get(pinFile));
  assert.deepEqual(result.panelStyles, { sourcePath: 'site/panel.css', sha256: digest('new'), registryRevision: target });
  assert.deepEqual(result.notices, { sourcePath: 'site/NOTICES.txt', sha256: digest('notices'), registryRevision: target });
  assert.deepEqual(result.metrics, { rowHeight: 38 });
  assert.equal(result.profile.registryRevision, target);
});

test('a listed file stops the update when its bytes cannot be proven', () => {
  assert.throws(() => reconcileProjectionReceipts(setup({ panel: 'edited' })), /prior pin: .*panelStyles/u);
  assert.throws(() => reconcileProjectionReceipts(setup({ nextNotices: 'changed' })), /regeneration: .*notices/u);
  assert.throws(() => reconcileProjectionReceipts({ ...setup(), prepared: file => Buffer.from(file.includes('panel') ? 'other' : 'profile') }),
    /regeneration: .*panelStyles/u);
  assert.throws(() => reconcileProjectionReceipts({ ...setup(), isOwnerAncestor: () => false }), /does not match/u);
});

test('the Sheets patch admits design outputs and still refuses other files', () => {
  const snapshot = 'sheets/invocation-catalog.json';
  // A pin move rebuilds these three, and the ribbon and dialog files follow the Design System.
  assert.doesNotThrow(() => verifyPaths([snapshot, 'sheets/dist/artifact-digest.json', 'sheets/dist/artifact-manifest.json', 'sheets/dist/sw.js',
    'sheets/dist/command-ribbon.css.gz', 'sheets/dist/dialog-shell.js', 'sheets/dist/worksheet.js.gz']));
  assert.doesNotThrow(() => verifyPaths([snapshot, 'sheets/dist/floating-panel.css.gz', 'sheets/dist/skills-commands.js',
    'sheets/dist/collection-layout.js.gz', 'sheets/dist/floating-panel.js.gz']));
  for (const file of ['sheets/dist/core.mjs', 'sheets/dist/index.html', 'scripts/build-sheets.mjs', 'design/floating-panel.css', 'package.json'])
    assert.throws(() => verifyPaths([snapshot, file]), /Expected only registered/u);
});
