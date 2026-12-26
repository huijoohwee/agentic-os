import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { changedOwnerInputs, ownerInputPaths, ownerPackageRevision } from '../scripts/consumer-pin-inputs.mjs';
import { selectChangedConsumers } from '../scripts/publish-consumer-pin.mjs';
import { planConsumerPin } from '../scripts/promote-consumer-pin.mjs';

const revision = 'a'.repeat(40);
test('only exact owner pins and supported package inputs are admitted', () => {
  assert.equal(ownerPackageRevision({ devDependencies: { 'agentic-os': 'github:huijoohwee/agentic-os#' + revision } }), revision);
  assert.equal(ownerPackageRevision({ devDependencies: { 'agentic-os': '^1.0.0' } }), null);
  for (const files of [undefined, [], ['!runtime'], ['../runtime'], ['runtime/**']]) {
    assert.equal(ownerInputPaths({ files }), null);
  }
  assert.ok(ownerInputPaths({ files: ['runtime'] }, ['LICENSE.md']).includes('LICENSE.md'));
  assert.ok(ownerInputPaths({ files: ['runtime'], bin: { run: './cli.mjs' } }).includes('cli.mjs'));
  assert.equal(ownerInputPaths({ files: ['runtime'], bundledDependencies: ['x'] }), null);
});

test('Git trees distinguish unshipped changes, shipped changes and missing objects', t => {
  const root = mkdtempSync(join(tmpdir(), 'consumer-pin-inputs-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const put = (path, content) => writeFileSync(join(root, path), content);
  const commit = () => {
    git('add', '-A');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'fixture');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  mkdirSync(join(root, 'runtime'));
  put('package.json', '{"files":["runtime"]}');
  put('runtime/main.mjs', 'export const x = 1;');
  put('notes.txt', 'one');
  const first = commit();
  put('notes.txt', 'two');
  const notes = commit();
  assert.deepEqual(changedOwnerInputs(root, first, notes), []);
  put('runtime/main.mjs', 'export const x = 2;');
  const runtime = commit();
  assert.deepEqual(changedOwnerInputs(root, notes, runtime), ['runtime/main.mjs']);
  rmSync(join(root, 'runtime/main.mjs'));
  const removed = commit();
  assert.deepEqual(changedOwnerInputs(root, runtime, removed), ['runtime/main.mjs']);
  assert.equal(changedOwnerInputs(root, 'f'.repeat(40), removed), null);
  put('runtime/plan.md', 'one');
  const shipped = commit();
  put('.gitattributes', 'runtime/plan.md export-ignore\n');
  const excluded = commit();
  assert.deepEqual(changedOwnerInputs(root, shipped, excluded), ['.gitattributes']);
  put('runtime/plan.md', 'two');
  const edited = commit();
  assert.deepEqual(changedOwnerInputs(root, excluded, edited), []);
  put('.gitattributes', '');
  assert.deepEqual(changedOwnerInputs(root, excluded, commit()), ['.gitattributes', 'runtime/plan.md']);
  const calls = [];
  const decisions = selectChangedConsumers(['one', 'two', 'current', 'unknown'], root, notes, (operation, value) => {
    calls.push([operation, value]);
    if (operation === 'manifest') return { devDependencies: {
      'agentic-os': value === 'unknown' ? '^1' :
        'github:huijoohwee/agentic-os#' + (value === 'current' ? notes : first),
    } };
    if (operation === 'ancestor') return true;
  });
  assert.deepEqual(decisions.map(row => row.prepare), [false, false, false, true]);
  assert.equal(calls.filter(([operation]) => operation === 'ensure-tree').length, 1);
  const divergent = selectChangedConsumers(['one'], root, notes, operation =>
    operation === 'manifest' ? { devDependencies: { 'agentic-os': 'github:huijoohwee/agentic-os#' + first } } : false);
  assert.equal(divergent[0].prepare, true);
});

test('one candidate batches OS and owner projections using the pinned Git blobs', () => {
  const previous = Buffer.from('old source');
  const next = Buffer.from('new source');
  const blob = bytes => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  const current = 'a'.repeat(40), target = 'b'.repeat(40), pin = 'c'.repeat(40);
  const spec = 'https://codeload.github.com/huijoohwee/agentic-os/tar.gz/' + current;
  const input = {
    manifest: { devDependencies: { 'agentic-os': spec } },
    lock: { packages: { '': { devDependencies: { 'agentic-os': spec } },
      'node_modules/agentic-os': { resolved: spec, integrity: 'sha512-test' } } },
    workflows: { ci: 'uses: huijoohwee/agentic-os/.github/actions/owner-reuse@' + current },
    projections: { 'public/a': { owner: 'agentic-design-system', source: 'site/a', pin: current },
      'public/b': { owner: 'agentic-design-system', source: 'site/b', pin: current } },
    catalog: { pins: { 'agentic-design-system': pin },
      assets: [['agentic-design-system', 'site/a', blob(next)], ['agentic-design-system', 'site/b', blob(next)]] },
    target, blob: () => blob(previous),
    readOwnerBlob: (_, revision) => revision === current ? previous : next,
    isOwnerAncestor: () => true,
  };
  const candidate = planConsumerPin(input);
  assert.equal(candidate.projected['public/a'].pin, pin);
  assert.deepEqual(candidate.projectionWrites, { 'public/a': next, 'public/b': next });
  assert.throws(() => planConsumerPin({ ...input, isOwnerAncestor: () => false }), /does not advance/u);
  assert.throws(() => planConsumerPin({ ...input, readOwnerBlob: () => previous }), /pinned Git blob/u);
});

test('package-only consumers can advance without a reusable workflow action', () => {
  const current = 'a'.repeat(40), target = 'b'.repeat(40);
  const spec = 'https://codeload.github.com/huijoohwee/agentic-os/tar.gz/' + current;
  const input = {
    manifest: { devDependencies: { 'agentic-os': spec } },
    lock: { packages: { '': { devDependencies: { 'agentic-os': spec } },
      'node_modules/agentic-os': { resolved: spec, integrity: 'sha512-test' } } },
    workflows: { ci: 'run: npm ci' }, catalog: { pins: {}, assets: [] }, target,
  };
  assert.equal(planConsumerPin(input).changed, true);
  assert.throws(() => planConsumerPin({ ...input, workflows: {
    ci: 'uses: huijoohwee/agentic-os/.github/actions/fleet-reuse@' + current,
  } }), /action pins must agree/u);
});
