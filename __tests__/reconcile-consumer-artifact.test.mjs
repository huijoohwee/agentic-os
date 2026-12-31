import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { reconcileCommerceBaseView, reconcileCommerceGraphView, reconcileGraphTokens, selectGraphBase, waitFor } from '../scripts/reconcile-consumer-artifact.mjs';

const design = 'd'.repeat(40), older = 'e'.repeat(40), graph = 'a'.repeat(40);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const site = 'node_modules/agentic-design-system/site/';
const names = ['graph-data-view.js', 'graph-data-view.css', 'graph-ui-tokens.css'];
const manifestOf = (inputs, outputs, change = {}) => JSON.stringify({ sourceRevision: graph, sourceDirty: false,
  inputs: Object.entries(inputs).map(([file, text]) => ({ path: site + file, sha256: digest(text) })),
  outputs: Object.entries(outputs).map(([path, text]) => ({ path, sha256: digest(text) })), ...change });

// Commerce ships `shipped`; its view was built from `embedded`, and Graph main builds from `current`.
function commerce(t, { shipped, embedded, current = shipped, pin = design, embeddedChange, change, tamper }) {
  const root = mkdtempSync(join(tmpdir(), 'commerce-view-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (base, file, text) => { mkdirSync(dirname(join(base, file)), { recursive: true }); writeFileSync(join(base, file), text); };
  for (const [file, text] of Object.entries(shipped)) write(root, 'public/agentic-design-system/' + file, text);
  const before = Object.fromEntries(names.map(name => [name, 'old ' + name]));
  for (const [name, text] of Object.entries(before)) write(root, 'public/local-first/' + name, text);
  write(root, 'config/graph-data-view.json', manifestOf(embedded, before, embeddedChange));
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

test('a view that takes React from the Base artifact is rebuilt the same way', t => {
  const drift = { shipped: { 'toolbar.css': 'new' }, embedded: { 'toolbar.css': 'old' } }, shared = { baseModule: './base.js' };
  const built = ({ calls }) => calls.find(([exe]) => exe === 'node').slice(4);
  const alone = commerce(t, drift), together = commerce(t, { ...drift, embeddedChange: shared, change: shared });
  for (const view of [alone, together]) assert.deepEqual(view.reconcile(), { ready: true });
  assert.deepEqual([built(alone), built(together)], [[], ['--base-module=./base.js']]);
  assert.throws(commerce(t, { ...drift, embeddedChange: shared }).reconcile, /selected Graph revision/u, 'a second React never slips back in');
});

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

// Commerce ships the stylesheet `shipped`; its Base view was built with `embedded`, and Base main builds with `current`.
function commerceBase(t, { shipped, embedded, current = shipped, contract = 'view/v1', tamper }) {
  const root = mkdtempSync(join(tmpdir(), 'commerce-base-view-')), base = 'b'.repeat(40), calls = [], plan = { files: [] };
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = 'packages/views-react/', input = text => [{ path: source + 'src/browser/shared-ui-profile.css', sha256: digest(text) }];
  const write = (file, bytes) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), bytes); };
  const read = file => readFileSync(join(root, file));
  write('public/local-first/shared-ui-profile.css', shipped);
  write('public/local-first/view.js.gz', gzipSync('old js'));
  write('public/local-first/view.css', 'old css');
  write('config/agentic-base-data-view.json', JSON.stringify({ source: { package: 'views', revision: older }, contract: { source: 'view/v1', export: 'mount' },
    build: { esbuild: '1.0.0' }, inputs: input(embedded), outputs: ['js', 'css'].map(type => ({ path: 'view.' + type, sourcePath: 'browser.' + type })) }));
  const built = { 'browser.js': 'new js', 'browser.css': 'new css' }, owner = { ...built, 'browser-data-view.manifest.json': JSON.stringify({
    sourceContract: contract, bundle: { esbuild: '2.0.0' }, inputs: input(current), outputs: Object.entries(built).map(([path, text]) => ({ path, sha256: digest(text) })) }) };
  const reconcile = () => reconcileCommerceBaseView(root, plan, { baseMain: name => { calls.push(name); return base; }, readBase: (revision, path) => {
    calls.push(path.split('/').at(-1));
    assert.equal(revision, base, 'every file comes from the selected revision');
    return Buffer.from(calls.at(-1) === tamper ? 'changed later' : owner[path.replace(source + 'dist/', '')]);
  } });
  return { plan, calls, reconcile, read, base, owner };
}

test('Commerce keeps its Base view while the shared stylesheet still matches', t => {
  const { plan, calls, reconcile } = commerceBase(t, { shipped: 'same', embedded: 'same' });
  assert.deepEqual(reconcile(), { ready: true });
  assert.deepEqual([plan.files, calls], [[], []], 'no revision lookup or download');
});

test('a new shared stylesheet brings in the view that Base built with it', t => {
  const { plan, calls, reconcile, read, base, owner } = commerceBase(t, { shipped: 'new', embedded: 'old' });
  assert.deepEqual(reconcile(), { ready: true });
  assert.deepEqual(plan.files, ['public/local-first/view.js.gz', 'public/local-first/view.css', 'config/agentic-base-data-view.json']);
  assert.equal(gunzipSync(read('public/local-first/view.js.gz')).toString(), 'new js');
  assert.equal(read('public/local-first/view.js.gz')[9], 255, 'every platform packs the same bytes');
  assert.equal(read('public/local-first/view.css').toString(), 'new css');
  const pin = JSON.parse(read('config/agentic-base-data-view.json'));
  assert.deepEqual(pin.source, { package: 'views', revision: base, buildManifestSha256: digest(owner['browser-data-view.manifest.json']) });
  assert.deepEqual([pin.contract.export, pin.build.esbuild, pin.inputs[0].sha256], ['mount', '2.0.0', digest('new')]);
  assert.deepEqual(pin.outputs[1], { path: 'view.css', sourcePath: 'browser.css', bytes: 7, sha256: digest('new css') });
  calls.length = 0;
  assert.deepEqual(reconcile(), { ready: true });
  assert.deepEqual(calls, [], 'a second pass has nothing to fetch');
});

test('Commerce waits for Base, and refuses a view that Base did not prove', t => {
  t.mock.method(console, 'log', () => {});
  const waiting = commerceBase(t, { shipped: 'new', embedded: 'old', current: 'old' });
  assert.deepEqual(waiting.reconcile(), { ready: false });
  assert.deepEqual([waiting.plan.files, waiting.calls], [[], ['huijoohwee/agentic-base', 'browser-data-view.manifest.json']]);
  for (const [options, reason] of [[{ contract: 'view/v2' }, /another contract/u], [{ tamper: 'browser.css' }, /differs from its manifest: browser\.css/u]]) {
    const { plan, reconcile, read } = commerceBase(t, { shipped: 'new', embedded: 'old', ...options });
    assert.throws(reconcile, reason);
    assert.deepEqual([plan.files, read('public/local-first/view.css').toString()], [[], 'old css'], 'nothing is half written');
  }
});

test('Graph moves its Base package only to a Base main that uses its new stylesheet', t => {
  const root = mkdtempSync(join(tmpdir(), 'graph-base-')), name = '@agentic-base/views-react', main = 'b'.repeat(40), calls = [];
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'canvas/src/styles'), { recursive: true });
  writeFileSync(join(root, 'canvas/src/styles/shared-ui-profile.css'), 'new');
  writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { [name]: `https://codeload.github.com/huijoohwee/agentic-base/tar.gz/${older}` } }));
  const select = stylesheets => {
    calls.length = 0;
    return selectGraphBase(root, { baseMain: repository => { calls.push(repository); return main; },
      readBase: (revision, path) => { calls.push(path); return Buffer.from(stylesheets[revision]); } });
  };
  const stylesheet = 'packages/views-react/src/browser/shared-ui-profile.css';
  assert.deepEqual(select({ [older]: 'new', [main]: 'newer' }), { ready: true, pins: {} });
  assert.deepEqual(calls, [stylesheet], 'a package that still matches is left alone');
  assert.deepEqual(select({ [older]: 'old', [main]: 'new' }), { ready: true, pins: { [name]: main } });
  assert.deepEqual(calls, [stylesheet, 'huijoohwee/agentic-base', stylesheet]);
  assert.deepEqual(select({ [older]: 'old', [main]: 'old' }), { ready: false });
});

test('Graph derives its run-time token values again only after a token file moved', () => {
  const ui = 'grph-shared/src/ui/', derived = [ui + 'design-runtime-profile.json', ui + 'graph-profile.pin.json'], calls = [];
  const run = changed => (...command) => { calls.push(command.flat().join(' ')); return calls.at(-1).startsWith('git diff') ? changed.join('\n') : ''; };
  const untouched = { files: ['package.json', ui + 'graph-profile.pin.json'] };
  reconcileGraphTokens('', untouched, run(derived));
  assert.deepEqual([calls, untouched.files.length], [[], 2]);
  for (const file of ['shared-ui-profile.json', 'graph-profile.json']) {
    const plan = { files: [ui + file, ui + 'graph-profile.pin.json'] };
    reconcileGraphTokens('', plan, run(derived));
    assert.equal(calls.shift(), 'node scripts/derive-design-runtime-profile.mjs');
    assert.deepEqual(plan.files, [ui + file, derived[1], derived[0]], 'each file is listed once');
    calls.length = 0;
  }
  assert.throws(() => reconcileGraphTokens('', { files: [ui + 'graph-profile.json'] }, run(['package.json'])), /Unexpected generated file: package\.json/u);
});

test('a waiting product reports which owner it waits for and changes nothing', t => {
  const log = t.mock.method(console, 'log', () => {});
  assert.deepEqual(waitFor('agentic-base', 'agentic-graph'), { changed: false, status: 'waiting-for-agentic-base' });
  assert.match(log.mock.calls[0].arguments[0], /^agentic-graph waits: agentic-base main/u);
});
