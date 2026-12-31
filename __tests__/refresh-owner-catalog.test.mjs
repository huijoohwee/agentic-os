import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ownerAssets } from '../scripts/check-owner-reuse.mjs';
import { planLocalProjections, planPresetPins, refreshOwnerCatalog } from '../scripts/refresh-owner-catalog.mjs';
import { discoverOwners, hasDiscussion, relevantOwnerPaths } from '../scripts/publish-owner-catalog.mjs';

test('advance only relevant protected owner inputs and retain their Git history', t => {
  const workspace = mkdtempSync(join(tmpdir(), 'owner-refresh-'));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const root = join(workspace, 'agentic-geo');
  mkdirSync(join(root, 'src'), { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const commit = () => {
    git('add', '-A'); git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture');
    const rev = git('rev-parse', 'HEAD'); git('update-ref', 'refs/remotes/origin/main', rev); return rev;
  };
  git('init', '-q');
  writeFileSync(join(root, 'src/core.mjs'), 'export const v = 1;\n');
  const prior = commit();
  const policy = { pins: { 'agentic-geo': prior }, baselines: {}, references: [], assets: ownerAssets(root, 'agentic-geo', prior) };
  writeFileSync(join(root, 'README.md'), 'unrelated\n');
  const docs = commit();
  assert.deepEqual(refreshOwnerCatalog(workspace, policy, { 'agentic-geo': docs }).changed, []);
  writeFileSync(join(root, 'src/transit-stops.mjs'), 'export const stops = [];\n');
  const packaged = commit();
  const moved = refreshOwnerCatalog(workspace, policy, { 'agentic-geo': packaged });
  assert.equal(moved.policy.pins['agentic-geo'], packaged);
  assert.deepEqual(moved.policy.assets, policy.assets);
  writeFileSync(join(root, 'src/core.mjs'), 'export const v = 2;\n');
  const next = commit();
  const result = refreshOwnerCatalog(workspace, policy, { 'agentic-geo': next });
  assert.deepEqual(result.changed, ['agentic-geo']);
  assert.equal(result.policy.pins['agentic-geo'], next);
  assert.deepEqual(result.policy.assets, ownerAssets(root, 'agentic-geo', next));
  assert.ok(result.policy.assets[0].includes(policy.assets[0][2]));
  assert.throws(() => refreshOwnerCatalog(workspace, policy, { 'agentic-geo': docs }), /moved/u);
  assert.throws(() => refreshOwnerCatalog(workspace, policy, { 'unregistered': next }), /enrolled/u);
  const consumer = join(workspace, 'consumer');
  mkdirSync(join(consumer, '.agentic-os'), { recursive: true });
  mkdirSync(join(consumer, 'src'));
  writeFileSync(join(consumer, 'src/core.mjs'), 'export const v = 1;\n');
  writeFileSync(join(consumer, '.agentic-os/owner-projections.json'), JSON.stringify({
    'src/core.mjs': { owner: 'agentic-geo', source: 'src/core.mjs', pin: prior },
  }));
  execFileSync('git', ['init', '-q'], { cwd: consumer });
  execFileSync('git', ['add', '-A'], { cwd: consumer });
  execFileSync('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture'], { cwd: consumer });
  const writes = planLocalProjections(workspace, consumer, policy, result.policy);
  assert.equal(writes['src/core.mjs'].toString(), 'export const v = 2;\n');
  assert.equal(JSON.parse(writes['.agentic-os/owner-projections.json'])['src/core.mjs'].pin, next);
  assert.deepEqual(Object.keys(writes).sort(), ['.agentic-os/owner-projections.json', 'src/core.mjs']);
  const link = rev => `[gateway]: https://github.com/huijoohwee/agentic-geo/blob/${rev}/references/README.md\n`;
  mkdirSync(join(consumer, 'catalog'));
  writeFileSync(join(consumer, 'catalog/prompt-preset-source.json'), JSON.stringify({
    repository: 'github.com/huijoohwee/agentic-geo', revision: prior, sha256: 'e'.repeat(64), compatibilityPath: 'src/core.mjs' }));
  writeFileSync(join(consumer, 'DOCUMENTS.md'), link(prior));
  mkdirSync(join(consumer, 'runtime/agents'), { recursive: true });
  writeFileSync(join(consumer, 'runtime/agents/MIGRATION-DOCS.json'), JSON.stringify({ files: [
    { destination: 'src/core.mjs', sha256: 'e'.repeat(64) }] }));
  execFileSync('git', ['add', '-A'], { cwd: consumer });
  execFileSync('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'pins'], { cwd: consumer });
  const linked = planLocalProjections(workspace, consumer, policy, result.policy);
  assert.equal(JSON.parse(linked['catalog/prompt-preset-source.json']).revision, next);
  assert.equal(linked['DOCUMENTS.md'].toString(), link(next));
  assert.equal(JSON.parse(linked['runtime/agents/MIGRATION-DOCS.json']).files[0].sha256,
    createHash('sha256').update('export const v = 2;\n').digest('hex'));
});

test('preset pins move together and refuse an unexpected record or link', () => {
  const [old, next] = ['a'.repeat(40), 'b'.repeat(40)], path = 'runtime/agents/docs/PROMPT-PRESETS.md';
  const pin = JSON.stringify({ repository: 'github.com/huijoohwee/agentic-gateway', revision: old, sha256: 'c'.repeat(64), compatibilityPath: path });
  const snapshot = `https://github.com/huijoohwee/agentic-gateway/blob/${old}/docs/plan.md\n`;
  const link = rev => `[gateway]: https://github.com/huijoohwee/agentic-gateway/blob/${rev}/references/README.md\n`;
  const manifest = sha256 => JSON.stringify({ files: [{ destination: path, sourceSha256: 'f'.repeat(64), sha256 }] });
  const plan = (index, target = path, owner = 'agentic-gateway', docs = manifest('c'.repeat(64))) =>
    planPresetPins(pin, index, docs, owner, target, next, Buffer.from('presets\n'));
  const writes = plan(link(old) + snapshot);
  assert.deepEqual(JSON.parse(writes['catalog/prompt-preset-source.json']), { ...JSON.parse(pin), revision: next,
    sha256: createHash('sha256').update('presets\n').digest('hex') });
  assert.equal(writes['DOCUMENTS.md'].toString(), link(next) + snapshot);
  assert.equal(writes['runtime/agents/MIGRATION-DOCS.json'].toString(), manifest(createHash('sha256').update('presets\n').digest('hex')));
  assert.deepEqual(plan('', 'other.md'), {});
  assert.throws(() => plan(link(old), path, 'agentic-gateway', manifest('9'.repeat(64))), /manifest differs/u);
  assert.throws(() => plan(link('d'.repeat(40))), /one linked pin/u);
  assert.throws(() => plan(link(old), path, 'agentic-geo'), /Invalid preset pin/u);
});

test('app notices do not block a stale candidate, but discussion does', () => {
  const app = { user: { type: 'Bot' } }, person = { user: { type: 'User' } };
  assert.equal(hasDiscussion({ comments: 0, review_comments: 0 }, [], []), false);
  assert.equal(hasDiscussion({ comments: 1, review_comments: 0 }, [app], []), false);
  assert.equal(hasDiscussion({ comments: 2, review_comments: 0 }, [app, person], []), true);
  assert.equal(hasDiscussion({ comments: 1, review_comments: 0 }, [{ user: null }], []), true);
  assert.equal(hasDiscussion({ comments: 101, review_comments: 0 }, Array(100).fill(app), []), true);
  assert.equal(hasDiscussion({ comments: 0, review_comments: 1 }, [], []), true);
  assert.equal(hasDiscussion({ comments: 0, review_comments: 0 }, [], [app]), true);
});

test('discovery avoids unchanged owners and fails on divergent history or missing checks', () => {
  const pins = Object.fromEntries(['agentic-gateway','agentic-design-system','agentic-sheets','agentic-base','agentic-geo'].map((n,i) => [n, String(i + 1).repeat(40)]));
  const policy = { pins };
  const calls = [];
  const observe = (op, owner, prior) => {
    calls.push([op, owner]);
    if (op === 'main') return owner === 'agentic-geo' ? 'a'.repeat(40) : pins[owner];
    if (op === 'compare') return { status: 'ahead', mergeBase: prior, paths: ['src/core.mjs'] };
  };
  assert.deepEqual(discoverOwners(policy, observe), { 'agentic-geo': 'a'.repeat(40) });
  assert.deepEqual(calls.filter(([op]) => op === 'checks'), [['checks','agentic-geo']]);
  assert.equal(relevantOwnerPaths('agentic-geo', ['README.md']), false);
  assert.equal(relevantOwnerPaths('agentic-geo', ['package.json', 'test/transit-stops.test.mjs']), false);
  assert.equal(relevantOwnerPaths('agentic-geo', ['data/sg/rail/stations.geojson']), true);
  assert.equal(relevantOwnerPaths('agentic-gateway', ['references/index.json']), true);
  assert.equal(relevantOwnerPaths('agentic-sheets', ['package.json', 'sheets/invocation-catalog.json']), false,
    'a version update alone must not start another one');
  assert.equal(relevantOwnerPaths('agentic-sheets', ['sheets/invocation-catalog.json', 'sheets/app.mjs']), true);
  assert.throws(() => discoverOwners(policy, (op, owner) => op === 'main' ? 'a'.repeat(40) : {status:'diverged'}), /ancestor/u);
  assert.throws(() => discoverOwners(policy, (...args) => {
    if (args[0] === 'checks') throw Error('checks pending');
    return observe(...args);
  }), /checks pending/u);
});
