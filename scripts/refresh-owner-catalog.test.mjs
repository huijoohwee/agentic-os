import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ownerAssets } from './check-owner-reuse.mjs';
import { planLocalProjections, refreshOwnerCatalog } from './refresh-owner-catalog.mjs';
import { discoverOwners, relevantOwnerPaths } from './publish-owner-catalog.mjs';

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
  assert.equal(relevantOwnerPaths('agentic-gateway', ['references/index.json']), true);
  assert.throws(() => discoverOwners(policy, (op, owner) => op === 'main' ? 'a'.repeat(40) : {status:'diverged'}), /ancestor/u);
  assert.throws(() => discoverOwners(policy, (...args) => {
    if (args[0] === 'checks') throw Error('checks pending');
    return observe(...args);
  }), /checks pending/u);
});
