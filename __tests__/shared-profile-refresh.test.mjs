import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { reconcileProjectionReceipts } from '../scripts/promote-consumer-pin.mjs';

const digest = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
const prior = 'a'.repeat(40), target = 'b'.repeat(40), file = 'design/shared-ui-profile.pin.json';
const profile = tokens => Buffer.from(JSON.stringify({ schema: 'agentic-design-system/shared-ui-profile/v1', id: 'shared-ui',
  tokens: tokens.map(([cssVar, value, type = 'dimension']) => ({ key: cssVar, cssVar, type, value })) }));

/** One receipt whose owner moves from `before` to `after`; its CSS copy is already refreshed. */
function refresh({ before, after, metrics = { rowHeight: 38, bodyFontSize: 14 }, recorded = profile(before), next = profile(after),
  oldCss = 'old css', newCss = 'new css' }) {
  const old = Buffer.from(oldCss), css = Buffer.from(newCss), copy = 'design/shared-ui-profile.css';
  const receipt = { schema: 'agentic-design-system/consumer-pin/v1', metrics, profile: {
    owner: 'github.com/huijoohwee/design', sourceRevision: prior, registryRevision: prior, sourcePath: 'site/profile.json',
    sourceSha256: digest(recorded), projectionPath: 'site/profile.css', projectionSha256: digest(old) } };
  return JSON.parse(reconcileProjectionReceipts({ files: [file], changes: [{ name: 'design', prior, target }],
    projections: { [copy]: { owner: 'design', source: 'site/profile.css', pin: target } }, readReceipt: () => JSON.stringify(receipt),
    previous: () => old, prepared: () => css, isOwnerAncestor: () => true,
    readOwnerBlob: (_owner, revision, path) => path === 'site/profile.css' ? css : revision === target ? next : profile(before),
  }).get(file));
}
const row = ['--row-height', '38px'], font = ['--font-size-body', '0.875rem'];
const tone = ['--tone', 'light-dark(oklch(38% 0.1 14), oklch(80% 0.1 14))', 'themed-color'];

test('a changed profile advances when no recorded metric can depend on the change', () => {
  const after = [row, font, ['--tone', 'light-dark(oklch(50% 0.1 14), oklch(80% 0.1 14))', 'themed-color'], ['--card-gap', '12px']];
  const result = refresh({ before: [row, font, tone, ['--inset', '20px']], after });
  assert.deepEqual(result.metrics, { rowHeight: 38, bodyFontSize: 14 });
  assert.deepEqual([result.profile.sourceRevision, result.profile.registryRevision], [target, target]);
  assert.equal(result.profile.sourceSha256, digest(profile(after)));
  assert.equal(result.profile.projectionSha256, digest('new css'));
  assert.equal(refresh({ before: [row], after: [font], metrics: null }).profile.sourceRevision, target);
});

test('a changed profile stops when a recorded metric may be out of date', () => {
  const stops = change => assert.throws(() => refresh(change), /Profile source changed and requires native regeneration/u);
  stops({ before: [row, font], after: [['--row-height', '40px'], font] });
  stops({ before: [row, font], after: [row, ['--font-size-body', '1rem']] });
  stops({ before: [row, font], after: [font] });
  stops({ before: [row, ['--row', 'var(--row-height)', 'reference']], after: [row, ['--row', 'var(--other)', 'reference']] });
});

test('a changed profile stops when either version cannot be proven or read', () => {
  const stops = change => assert.throws(() => refresh({ before: [row], after: [row, font], ...change }), /requires native regeneration/u);
  stops({ recorded: profile([font]) });
  stops({ next: Buffer.from('{"schema":"agentic-design-system/shared-ui-profile/v2","tokens":[]}') });
  stops({ next: Buffer.from('not json') });
  stops({ next: profile([row, row]) });
});

test('an unchanged profile keeps its source revision', () => {
  const result = refresh({ before: [row, font], after: [row, font] });
  assert.deepEqual([result.profile.sourceRevision, result.profile.registryRevision], [prior, target]);
});

test('a receipt that records the revision named in its CSS keeps doing so', () => {
  const css = (revision, bytes) => `/* Generated from agentic-design-system@${revision}; profile sha256 ${digest(bytes).slice(7)} */`;
  const before = [row], after = [row, font], built = 'c'.repeat(40), oldCss = css(prior, profile(before));
  assert.equal(refresh({ before, after, oldCss, newCss: css(built, profile(after)) }).profile.sourceRevision, built);
  assert.equal(refresh({ before, after, oldCss: css(built, profile(before)), newCss: css(built, profile(after)) }).profile.sourceRevision, target);
  assert.throws(() => refresh({ before, after, oldCss, newCss: css(built, profile(before)) }), /requires native regeneration/u);
  assert.throws(() => refresh({ before, after, oldCss, newCss: 'no header' }), /requires native regeneration/u);
});
