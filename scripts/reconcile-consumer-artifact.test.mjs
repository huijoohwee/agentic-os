import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { reconcileCommerceGraphView, waitForGraph } from './reconcile-consumer-artifact.mjs';

const design = 'd'.repeat(40), older = 'e'.repeat(40), graph = 'a'.repeat(40);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const site = 'node_modules/agentic-design-system/site/';
const names = ['graph-data-view.js', 'graph-data-view.css', 'graph-ui-tokens.css'];
const manifestOf = (inputs, outputs, change = {}) => JSON.stringify({ sourceRevision: graph, sourceDirty: false,
  inputs: Object.entries(inputs).map(([file, text]) => ({ path: site + file, sha256: digest(text) })),
  outputs: Object.entries(outputs).map(([path, text]) => ({ path, sha256: digest(text) })), ...change });

// Commerce ships `shipped`; its view was built from `embedded`, and Graph main builds from `current`.
function commerce(t, { shipped, embedded, current = shipped, pin = design, change, tamper }) {
  const root = mkdtempSync(join(tmpdir(), 'commerce-view-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (base, file, text) => { mkdirSync(dirname(join(base, file)), { recursive: true }); writeFileSync(join(base, file), text); };
  for (const [file, text] of Object.entries(shipped)) write(root, 'public/agentic-design-system/' + file, text);
  const before = Object.fromEntries(names.map(name => [name, 'old ' + name]));
  for (const [name, text] of Object.entries(before)) write(root, 'public/local-first/' + name, text);
  write(root, 'config/graph-data-view.json', manifestOf(embedded, before));
  const after = { ...before, 'graph-data-view.js': 'new js', 'graph-data-view.css': 'new css' };
  const calls = [], plan = { files: ['public/agentic-design-system/toolbar.css'] };
  let temp;
  const reconcile = () => reconcileCommerceGraphView(root, plan, design, {
    graphMain: name => { calls.push(['main', name]); return graph; },
    readGraph: (name, commit, path) => { calls.push(['read', name, commit, path]);
      return JSON.stringify({ dependencies: { 'agentic-design-system': `https://codeload.github.com/huijoohwee/agentic-design-system/tar.gz/${pin}` } }); },
    run: (cwd, exe, args) => {
      calls.push([exe, ...args]);
      if (args[0] === 'init') temp = cwd;
      if (exe !== 'node') return;
      for (const [name, text] of Object.entries(after)) write(args[2], name, name === tamper ? 'changed later' : text);
      write(args[2], 'graph-data-view.manifest.json', manifestOf(current, after, change));
    } });
  const read = file => readFileSync(join(root, file), 'utf8');
  return { plan, calls, reconcile, read, temp: () => temp };
}

test('Commerce keeps its Graph view while every shared file still matches', t => {
  const { plan, calls, reconcile } = commerce(t, { shipped: { 'toolbar.css': 'same' }, embedded: { 'toolbar.css': 'same', 'private.js': 'not shipped by Commerce' } });
  assert.deepEqual(reconcile(), { ready: true });
  assert.deepEqual(calls, [], 'no revision lookup, download or build');
  assert.equal(plan.files.length, 1);
});

for (const file of ['toolbar.css', 'icons.json']) {
  test(`a changed ${file} rebuilds the view from protected Graph main`, t => {
    const { plan, calls, reconcile, read, temp } = commerce(t, { shipped: { [file]: 'new' }, embedded: { [file]: 'old' } });
    assert.deepEqual(reconcile(), { ready: true });
    assert.deepEqual(plan.files.slice(1), ['config/graph-data-view.json', 'public/local-first/graph-data-view.js',
      'public/local-first/graph-data-view.css'], 'an unchanged output stays out of the update');
    assert.equal(read('public/local-first/graph-data-view.css'), 'new css');
    assert.equal(JSON.parse(read('config/graph-data-view.json')).sourceRevision, graph);
    assert.deepEqual(calls.filter(([exe]) => exe === 'main'), [['main', 'huijoohwee/agentic-graph']]);
    assert(calls.some(call => call[1] === 'fetch' && call.at(-1) === graph), 'only the selected revision is fetched');
    assert.deepEqual(calls.find(([exe]) => exe === 'npm').slice(1, 3), ['ci', '--ignore-scripts']);
    assert.equal(existsSync(temp()), false, 'the Graph checkout is removed');
    assert.deepEqual(reconcile(), { ready: true });
    assert.equal(calls.filter(([exe]) => exe === 'node').length, 1, 'a second pass has nothing to rebuild');
  });
}

test('Commerce waits for Graph only when a stylesheet differs', t => {
  t.mock.method(console, 'log', () => {});
  for (const pin of [older, 'main']) {
    const { plan, calls, reconcile, read } = commerce(t, { shipped: { 'toolbar.css': 'new' }, embedded: { 'toolbar.css': 'old' }, pin });
    assert.deepEqual(reconcile(), { ready: false });
    assert.deepEqual(calls.map(([exe]) => exe), ['main', 'read'], 'nothing is downloaded or built');
    assert.equal(plan.files.length, 1);
    assert.equal(read('public/local-first/graph-data-view.js'), 'old graph-data-view.js');
  }
  const { plan, calls, reconcile } = commerce(t, { shipped: { 'icons.json': 'new', 'toolbar.css': 'same' },
    embedded: { 'icons.json': 'old', 'toolbar.css': 'same' }, pin: older });
  assert.deepEqual(reconcile(), { ready: true }, 'the rest of the update goes ahead');
  assert.deepEqual(calls.map(([exe]) => exe), ['main', 'read']);
  assert.equal(plan.files.length, 1);
  assert.deepEqual(waitForGraph(), { changed: false, status: 'waiting-for-agentic-graph' });
});

test('a view that does not prove its source never reaches Commerce', t => {
  const drift = { shipped: { 'toolbar.css': 'new' }, embedded: { 'toolbar.css': 'old' } };
  for (const [options, reason] of [
    [{ change: { sourceRevision: older } }, /selected Graph revision/u],
    [{ change: { sourceDirty: true } }, /selected Graph revision/u],
    [{ change: { outputs: [{ path: '../escape.js', sha256: digest('x') }] } }, /selected Graph revision/u],
    [{ current: { 'toolbar.css': 'another' } }, /other Design System files: toolbar\.css/u],
    [{ tamper: 'graph-data-view.css' }, /differs from its manifest: graph-data-view\.css/u],
  ]) {
    const { plan, reconcile, read, temp } = commerce(t, { ...drift, ...options });
    assert.throws(reconcile, reason);
    assert.equal(plan.files.length, 1);
    assert.equal(read('public/local-first/graph-data-view.js'), 'old graph-data-view.js');
    assert.equal(existsSync(temp()), false);
  }
});
