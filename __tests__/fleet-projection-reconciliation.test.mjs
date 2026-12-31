import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isAtOrBefore, planOwnerProjections, planProjectionImports, protectedRevision, reconcileProjectionReceipts, reconcileWorkspacePins, reconcileInstalledDependencyHooks, planOwnerLockPin } from '../scripts/promote-consumer-pin.mjs';
import { refreshBaseViews, selectBaseRevision, sheetCopyEnrollments, verifyPaths } from '../scripts/prepare-sheets-pin-projection.mjs';
import { COMMERCE_NATIVE_RECEIPTS, findPublisherCandidate, genericReceipts, hasNewerPin, reconcileCommerceAssets, reconcilePlanningSnapshot, selectChangedConsumers } from '../scripts/publish-consumer-pin.mjs';
import { enrolledPackageDrift, planEnrolledPackages } from '../scripts/consumer-pin-inputs.mjs';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { gunzipSync, gzipSync } from 'node:zlib';
import { reconcileBaseBrowserArtifact } from '../scripts/reconcile-consumer-artifact.mjs';

test('consumer launch hooks reuse one installed dependency verifier without duplicating aliases', () => {
  const guard = 'node node_modules/agentic-os/bin/installed-dependencies.mjs';
  const scripts = { dev: 'node server.mjs', 'dev:alias': 'npm run dev', preview: 'node preview.mjs', predev: 'node prepare.mjs' };
  const result = reconcileInstalledDependencyHooks(scripts);
  assert.equal(result.predev, `${guard} && (node prepare.mjs)`);
  assert.equal(result.prepreview, guard);
  assert.equal(result['predev:alias'], undefined);
  assert.deepEqual(reconcileInstalledDependencyHooks(result), result);
  assert.throws(() => reconcileInstalledDependencyHooks({ dev: 'node server.mjs', predev: 'node other/installed-dependencies.mjs' }), /Conflicting/);
});

test('the fleet pin update installs the shared launch guard with the new owner revision', () => {
  const prior = 'a'.repeat(40), target = 'b'.repeat(40), base = 'https://codeload.github.com/huijoohwee/agentic-os/tar.gz/';
  const manifest = { scripts: { dev: 'node server.mjs' }, devDependencies: { 'agentic-os': base + prior } };
  const lock = { packages: { '': { devDependencies: manifest.devDependencies }, 'node_modules/agentic-os': { resolved: base + prior, dev: true } } };
  const resolved = { packages: { '': {}, 'node_modules/agentic-os': { resolved: base + target, integrity: 'sha512-example' } } };
  const plan = planOwnerLockPin(JSON.stringify(manifest, null, 2) + '\n', JSON.stringify(lock, null, 2) + '\n', resolved, target);
  assert.equal(JSON.parse(plan.manifest).scripts.predev, 'node node_modules/agentic-os/bin/installed-dependencies.mjs');
  assert.equal(JSON.parse(plan.lock).packages['node_modules/agentic-os'].resolved, base + target);
});

test('npm launch aliases run the shared guard once and stop when it fails', () => {
  const root = mkdtempSync(join(tmpdir(), 'agentic-fleet-hook-'));
  try {
    const verifier = join(root, 'node_modules/agentic-os/bin/installed-dependencies.mjs');
    mkdirSync(join(root, 'node_modules/agentic-os/bin'), { recursive: true });
    const scripts = reconcileInstalledDependencyHooks({ dev: 'node server.mjs', 'dev:alias': 'npm run dev' });
    writeFileSync(join(root, 'package.json'), JSON.stringify({ private: true, type: 'module', scripts }));
    writeFileSync(join(root, 'server.mjs'), "import { writeFileSync } from 'node:fs'; writeFileSync('started', 'yes');");
    writeFileSync(verifier, 'process.exit(19);');
    const run = () => spawnSync('npm', ['run', 'dev:alias'], { cwd: root, encoding: 'utf8', timeout: 30000 });
    assert.notEqual(run().status, 0);
    assert.equal(existsSync(join(root, 'started')), false);
    writeFileSync(verifier, "import { appendFileSync } from 'node:fs'; appendFileSync('checks', 'x');");
    const success = run();
    assert.equal(success.status, 0, success.stderr);
    assert.equal(readFileSync(join(root, 'checks'), 'utf8'), 'x');
    assert.equal(readFileSync(join(root, 'started'), 'utf8'), 'yes');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('Base rebuilds only its tracked browser outputs with its native generator', () => {
  const plan = { files: [] }, calls = [];
  const output = 'packages/views-react/dist/browser-data-view.js';
  reconcileBaseBrowserArtifact('/consumer', plan, (exe, args) => {
    calls.push([exe, ...args]);
    return args[0] === 'diff' ? output + '\n' : '';
  });
  assert.deepEqual(plan.files, [output]);
  assert.deepEqual(calls.slice(0, 2), [
    ['npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund'],
    ['node', 'scripts/build-browser-data-view.mjs', '--write'],
  ]);
});

function sheetsWithBase(profile, bundled, ownerCss) {
  const root = mkdtempSync(join(tmpdir(), 'agentic-sheets-base-'));
  for (const dir of ['design/base-views', 'sheets/dist']) mkdirSync(join(root, dir), { recursive: true });
  const read = file => readFileSync(join(root, file));
  writeFileSync(join(root, 'design/shared-ui-profile.css'), profile);
  writeFileSync(join(root, 'design/base-views/browser-data-view.css.gz'), gzipSync(bundled));
  writeFileSync(join(root, 'design/base-views/pin.json'), JSON.stringify({ repository: 'github.com/huijoohwee/agentic-base',
    revision: 'a'.repeat(40), source: 'packages/views-react/dist/', files: {} }));
  const owner = { 'site/vendor/base-profile.css': '|base|', 'packages/views-react/dist/browser-data-view.css': ownerCss,
    'packages/views-react/dist/browser-data-view.js': 'new js' };
  const plan = { files: [] };
  const refresh = base => refreshBaseViews(root, plan, { design: 'd'.repeat(40), base,
    readOwnerBlob: (_name, _revision, path) => Buffer.from(owner[path]) });
  return { root, plan, read, refresh };
}

test('a Sheets profile change brings the matching Base bundle', () => {
  const next = 'b'.repeat(40);
  const { root, plan, read, refresh } = sheetsWithBase('new', 'old|base|css', 'new|base|css');
  try {
    assert.deepEqual(refresh(() => next), { ready: true, baseRevision: next });
    assert.deepEqual(plan.files, ['design/base-views/browser-data-view.js.gz', 'sheets/dist/browser-data-view.js',
      'sheets/dist/browser-data-view.js.gz', 'design/base-views/browser-data-view.css.gz', 'design/base-views/pin.json']);
    assert.equal(gunzipSync(read('design/base-views/browser-data-view.css.gz')).toString(), 'new|base|css');
    assert.equal(read('sheets/dist/browser-data-view.js').toString(), 'new js');
    assert.equal(read('design/base-views/browser-data-view.js.gz')[9], 255);
    const pin = JSON.parse(read('design/base-views/pin.json'));
    assert.equal(pin.revision, next);
    assert.equal(pin.files['browser-data-view.js'], createHash('sha256').update('new js').digest('hex'));
    for (const file of plan.files)
      assert.throws(() => verifyPaths(['sheets/invocation-catalog.json', file]), /Expected only registered/u);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('Sheets waits without edits until Base embeds the new profile', () => {
  const { root, plan, read, refresh } = sheetsWithBase('new', 'old|base|css', 'old|base|css');
  try {
    const before = read('design/base-views/pin.json');
    assert.deepEqual(refresh(() => 'b'.repeat(40)), { ready: false });
    assert.deepEqual(refresh(() => null), { ready: false });
    assert.deepEqual(plan.files, []);
    assert.deepEqual(read('design/base-views/pin.json'), before);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('Sheets keeps its Base bundle when the profiles did not change', () => {
  const { root, plan, refresh } = sheetsWithBase('same', 'same|base|css', 'same|base|newer');
  try {
    assert.deepEqual(refresh(() => assert.fail('Base must not be read')), { ready: true });
    assert.deepEqual(plan.files, []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the promote job uses only the Base commit chosen by the projection job', () => {
  const older = 'a'.repeat(40), current = 'b'.repeat(40), main = () => current;
  assert.equal(selectBaseRevision(main, () => false, true), current);
  assert.equal(selectBaseRevision(main, () => true, false, older), older);
  assert.equal(selectBaseRevision(main, () => false, false, current), current);
  assert.equal(selectBaseRevision(main, () => true, false, ''), null);
  assert.throws(() => selectBaseRevision(main, () => false, false, older), /not on protected Base main/u);
});

test('version updates go out once a day or by hand, never because of a merge', () => {
  const workflow = readFileSync(new URL('../.github/workflows/promote-consumer-pins.yml', import.meta.url), 'utf8');
  const triggers = workflow.slice(workflow.indexOf('\non:\n'), workflow.indexOf('\npermissions:\n'));
  assert.deepEqual([...triggers.matchAll(/^  ([a-z_]+):$/gmu)].map(match => match[1]), ['schedule', 'workflow_dispatch']);
  assert.deepEqual([...triggers.matchAll(/cron: '([^']+)'/gu)].map(match => match[1]), ['43 4 * * 1-6', '43 4 * * 0'],
    'together the two entries name each day once');
  assert.doesNotMatch(workflow, /workflow_run/u);
});

test('a round keeps its owner revision while main moves and refuses one outside protected main', () => {
  const older = 'a'.repeat(40), main = 'b'.repeat(40), reply = (status, sha) => () => ({ status, merge_base_commit: { sha } });
  assert.equal(isAtOrBefore(main, main, () => assert.fail('the tip needs no comparison')), true);
  assert.equal(isAtOrBefore(older, main, reply('ahead', older)), true);
  for (const compare of [reply('diverged', 'c'.repeat(40)), reply('behind', main), reply('ahead', main), () => ({})])
    assert.equal(isAtOrBefore(older, main, compare), false);
  for (const value of ['', null, undefined, 'main', 'a'.repeat(39)])
    assert.equal(isAtOrBefore(value, main, () => assert.fail('an inexact revision is never compared')), false);
});

test('a round never moves a consumer back to an older owner revision', () => {
  const older = 'a'.repeat(40), newer = 'b'.repeat(40), other = 'c'.repeat(40);
  const pinned = revision => ({ devDependencies: { 'agentic-os': 'https://codeload.github.com/huijoohwee/agentic-os/tar.gz/' + revision } });
  const compare = (from, to) => from === older && to === newer ? { status: 'ahead', merge_base_commit: { sha: older } }
    : from === newer && to === older ? { status: 'behind', merge_base_commit: { sha: older } }
      : { status: 'diverged', merge_base_commit: { sha: 'd'.repeat(40) } };
  assert.equal(hasNewerPin(pinned(newer), older, compare), true);
  assert.equal(hasNewerPin(pinned(older), newer, compare), false, 'an older pin still advances');
  assert.equal(hasNewerPin(pinned(other), newer, compare), false, 'a pin outside main can still be repaired');
  for (const manifest of [pinned(newer), {}]) assert.equal(hasNewerPin(manifest, newer, () => assert.fail('nothing to compare')), false);
});

test('a selected owner revision needs protected history and its own successful push CI', t => {
  const root = mkdtempSync(join(tmpdir(), 'fleet-revision-')), path = process.env.PATH;
  t.after(() => { process.env.PATH = path; rmSync(root, { recursive: true, force: true }); });
  const older = 'a'.repeat(40), main = 'b'.repeat(40), stranger = 'c'.repeat(40), red = 'd'.repeat(40);
  writeFileSync(join(root, 'gh'), `#!${process.execPath}
const args = process.argv.slice(2), older = '${older}', main = '${main}', stranger = '${stranger}', red = '${red}';
const reply = value => console.log(JSON.stringify(value));
if (args[1]?.endsWith('/branches/main')) reply({ protected: true, commit: { sha: main } });
else if (args[1]?.includes('/compare/')) { const from = args[1].split('/compare/')[1].split('...')[0];
  reply({ status: from === stranger ? 'diverged' : 'ahead', merge_base_commit: { sha: from === stranger ? older : from } }); }
else if (args[1] === 'list') { const headSha = args[args.indexOf('--commit') + 1];
  reply([{ databaseId: 1, headSha, conclusion: headSha === red ? 'failure' : 'success' }]); }
else if (args[1] === 'view') reply({ jobs: ['budgets', 'test'].map(name => ({ name, conclusion: 'success' })) });
else if (args[1]?.includes('/contents/')) reply({ content: Buffer.from('{"pins":{}}').toString('base64') });
else process.exit(9);
`, { mode: 0o755 });
  process.env.PATH = `${root}:${path}`;
  assert.equal(protectedRevision(root).target, main);
  assert.equal(protectedRevision(root, older).target, older);
  assert.throws(() => protectedRevision(root, stranger), /not on protected main/u);
  assert.throws(() => protectedRevision(root, ''), /not on protected main/u);
  assert.throws(() => protectedRevision(root, red), /successful push CI/u);
});

test('workspace pins follow the root lock and reject divergent declarations', () => {
  const change = { name: 'design', spec: 'github:old', next: 'github:new' };
  const manifest = JSON.stringify({ devDependencies: { design: change.spec } });
  const lock = { packages: { '': {}, canvas: { devDependencies: { design: change.spec } } } };
  const writes = reconcileWorkspacePins(lock, [change], () => manifest);
  assert.equal(JSON.parse(writes.get('canvas/package.json')).devDependencies.design, change.next);
  assert.equal(lock.packages.canvas.devDependencies.design, change.next);
  assert.throws(() => reconcileWorkspacePins({ packages: { canvas: { devDependencies: { design: change.spec } } } },
    [change], () => '{"devDependencies":{"design":"other"}}'), /disagree/u);
});

test('projection receipts advance with their verified source bytes', () => {
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  const old = Buffer.from('old'), next = Buffer.from('next');
  const prior = 'a'.repeat(40), target = 'b'.repeat(40);
  const receipt = { owner: 'github.com/huijoohwee/design', revision: prior, path: 'site/panel.css', sha256: digest(old) };
  const input = { projections: { 'panel.css': { owner: 'design', source: 'site/panel.css', pin: target } },
    changes: [{ name: 'design', prior, target }], files: ['panel.pin.json'], readReceipt: () => JSON.stringify(receipt),
    previous: () => old, prepared: () => next };
  const result = JSON.parse(reconcileProjectionReceipts(input).get('panel.pin.json'));
  assert.equal(result.revision, target);
  assert.equal(result.sha256, digest(next));
  assert.throws(() => reconcileProjectionReceipts({ ...input, previous: () => next }), /does not match/u);
});

test('profile receipts advance independently verified older revisions', () => {
  const digest = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
  const bytes = Buffer.from('profile'), prior = 'a'.repeat(40), target = 'b'.repeat(40), older = 'c'.repeat(40);
  const receipt = { schema: 'agentic-design-system/consumer-pin/v1', profile: {
    owner: 'github.com/huijoohwee/design', registryRevision: older, sourcePath: 'site/profile.json',
    sourceSha256: digest(bytes), projectionPath: 'site/profile.css', projectionSha256: digest(bytes),
  } };
  const input = { projections: {}, changes: [{ name: 'design', prior, target }], files: ['profile.pin.json'],
    readReceipt: () => JSON.stringify(receipt), previous: () => bytes, prepared: () => bytes,
    readOwnerBlob: () => bytes, isOwnerAncestor: () => true };
  assert.equal(JSON.parse(reconcileProjectionReceipts(input).get('profile.pin.json')).profile.registryRevision, target);
  assert.throws(() => reconcileProjectionReceipts({ ...input, isOwnerAncestor: () => false }), /does not match/u);
  assert.throws(() => reconcileProjectionReceipts({ ...input, readOwnerBlob: () => Buffer.from('changed') }), /regeneration/u);
});

test('a receipt with its own writer never reaches the shared step', () => {
  const digest = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
  const bytes = Buffer.from('profile'), prior = 'a'.repeat(40), target = 'b'.repeat(40);
  const receipt = { schema: 'agentic-design-system/consumer-pin/v1', profile: {
    owner: 'github.com/huijoohwee/design', registryRevision: prior, sourcePath: 'site/profile.json',
    sourceSha256: digest(bytes), projectionPath: 'site/profile.css', projectionSha256: digest(bytes) } };
  const listed = [...COMMERCE_NATIVE_RECEIPTS, 'config/toolbar.pin.json', ''];
  // Commerce keeps this CSS in public/local-first, so reading it beside the receipt fails.
  const reconcile = files => reconcileProjectionReceipts({ projections: {}, changes: [{ name: 'design', prior, target }], files,
    readReceipt: file => file.includes('toolbar') ? '{}' : JSON.stringify(receipt), prepared: () => bytes,
    previous: file => { throw new Error(`missing ${file}`); }, readOwnerBlob: () => bytes, isOwnerAncestor: () => true });
  assert.throws(() => reconcile(genericReceipts(listed, [])), /missing config\/shared-ui-profile\.css/u);
  assert.equal(reconcile(genericReceipts(listed, COMMERCE_NATIVE_RECEIPTS)).size, 0);
  assert.deepEqual(genericReceipts(listed, COMMERCE_NATIVE_RECEIPTS), ['config/toolbar.pin.json']);
});

test('owner projections advance their receipts and verify both source blobs', () => {
  const hash = bytes => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  const before = Buffer.from('old'), after = Buffer.from('new');
  const prior = 'a'.repeat(40), target = 'b'.repeat(40);
  const input = { projections: { 'ui/profile.css': { owner: 'design', source: 'site/profile.css', pin: prior } },
    catalog: { pins: { design: target }, assets: [['design', 'site/profile.css', hash(after)]] },
    blob: () => hash(before), readOwnerBlob: (_owner, revision) => revision === prior ? before : after,
    isOwnerAncestor: () => true };
  const result = planOwnerProjections(input);
  assert.equal(result.projected['ui/profile.css'].pin, target);
  assert.deepEqual(result.projectionWrites['ui/profile.css'], after);
  assert.throws(() => planOwnerProjections({ ...input, isOwnerAncestor: () => false }), /does not advance/u);
  assert.throws(() => planOwnerProjections({ ...input, readOwnerBlob: () => after }), /differs/u);
});

test('direct owner drift selects consumers even when their OS pin is current', () => {
  const catalog = JSON.parse(readFileSync(new URL('../catalog/owner-reuse.json', import.meta.url)));
  const target = 'c'.repeat(40), prior = 'a'.repeat(40);
  const manifest = { devDependencies: {
    'agentic-os': 'https://codeload.github.com/huijoohwee/agentic-os/tar.gz/' + target,
    'agentic-design-system': 'github:huijoohwee/agentic-design-system#' + prior,
  } };
  assert.equal(enrolledPackageDrift(manifest, catalog), true);
  const decisions = selectChangedConsumers(['consumer'], '', target, operation => {
    assert.equal(operation, 'manifest');
    return manifest;
  });
  assert.deepEqual(decisions, [{ name: 'consumer', reason: 'enrolled-package-drift', prepare: true }]);
});

test('enrolled Git packages advance together with matching lock entries and owner ancestry', () => {
  const prior = 'a'.repeat(40), target = 'b'.repeat(40);
  const names = ['agentic-geo', 'agentic-design-system'];
  const spec = name => `github:huijoohwee/${name}#${prior}`;
  const manifest = { dependencies: { [names[0]]: spec(names[0]) },
    devDependencies: { [names[1]]: spec(names[1]) } };
  const lock = { packages: { '': manifest, ...Object.fromEntries(names.map(name =>
    [`node_modules/${name}`, { resolved: `git+ssh://git@github.com/huijoohwee/${name}.git#${prior}` }])) } };
  const catalog = { pins: Object.fromEntries(names.map(name => [name, target])) };
  const changes = planEnrolledPackages(manifest, lock, catalog, () => true);
  assert.deepEqual(changes.map(row => row.name), names);
  assert.ok(changes.every(row => row.next.endsWith('#' + target)));
  assert.throws(() => planEnrolledPackages(manifest, lock, catalog, () => false), /not an owner advance/u);
  assert.throws(() => planEnrolledPackages(manifest, { packages: {} }, catalog, () => true), /Invalid enrolled/u);
  assert.deepEqual(planEnrolledPackages(manifest, lock, { pins: Object.fromEntries(names.map(name => [name, prior])) }, () => false), []);
});

test('enroll only Sheets copies matching the selected owner source', () => {
  const assets = [['agentic-sheets', 'sheets/csv.mjs', 'abc']];
  const copies = [{ path: 'sheets/dist/csv.mjs', source: 'sheets/csv.mjs', blob: 'abc', sourceBlob: 'abc' }];
  assert.deepEqual(sheetCopyEnrollments({}, assets, copies), {
    'sheets/dist/csv.mjs': { owner: 'agentic-sheets', source: 'sheets/csv.mjs' },
  });
  assert.deepEqual(sheetCopyEnrollments({}, assets, [{ ...copies[0], blob: 'different' }]), {});
  assert.deepEqual(sheetCopyEnrollments({}, assets, [{ ...copies[0], sourceBlob: 'different' }]), {});
  assert.throws(() => sheetCopyEnrollments({ 'sheets/dist/csv.mjs': { owner: 'other' } }, assets, copies), /Conflicting/);
});

test('pin candidates recognize both existing and tree-qualified branches', () => {
  const pull = { number: 1, user: { login: 'publisher[bot]' }, base: { ref: 'main' },
    head: { ref: '', sha: 'a'.repeat(40), repo: { full_name: 'owner/repo' } } };
  for (const suffix of ['', '-cccccccccccc']) {
    pull.head.ref = `agent/pin-aaaaaaaaaaaa-bbbbbbbbbbbb${suffix}/agentic-os-pin`;
    assert.equal(findPublisherCandidate([pull], 'owner/repo', 'publisher'), pull);
  }
});

test('pinned projections include missing owner modules and their imports once', () => {
  const blob = text => {
    const bytes = Buffer.from(text);
    return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  };
  const modules = { 'sheets/csv.mjs': ['import', "'./schema.mjs';\n"].join(' '), 'sheets/schema.mjs': 'export const value = 1;\n' };
  const pin = 'a'.repeat(40);
  const input = {
    projections: { 'public/exchange.mjs': { owner: 'agentic-sheets', source: 'sheets/exchange.mjs', pin } },
    catalog: { pins: { 'agentic-sheets': pin }, assets: Object.entries(modules).map(([path, text]) => ['agentic-sheets', path, blob(text)]) },
    readProjection: () => Buffer.from(['import', "{ csv } from './csv.mjs';\n"].join(' ')),
    hasPath: () => false,
    readOwnerBlob: (_owner, _pin, path) => Buffer.from(modules[path]),
  };
  const result = planProjectionImports(input);
  assert.deepEqual(Object.keys(result.writes), ['public/csv.mjs', 'public/schema.mjs']);
  assert.equal(result.projections['public/csv.mjs'].source, 'sheets/csv.mjs');
  assert.throws(() => planProjectionImports({ ...input, readOwnerBlob: () => Buffer.from('different') }), /differs from catalog/);
  assert.throws(() => planProjectionImports({ ...input, catalog: { ...input.catalog, assets: [] } }), /Unregistered/);
});

test('planning receipts follow the same verified owner projections', () => {
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  const before = Buffer.from('previous'), after = Buffer.from('next');
  const prior = 'a'.repeat(40), target = 'b'.repeat(40);
  const snapshot = { 'agentic-sheets': prior, pins: [{ owner: 'agentic-sheets', revision: prior,
    path: 'sheets/formula.mjs', asset: 'formula.mjs', sha256: digest(before) }] };
  const projections = { 'public/local-first/formula.mjs': { owner: 'agentic-sheets', source: 'sheets/formula.mjs', pin: target } };
  const result = reconcilePlanningSnapshot(snapshot, projections, () => before, () => after);
  assert.equal(result['agentic-sheets'], target);
  assert.deepEqual(result.pins[0], { ...snapshot.pins[0], revision: target, sha256: digest(after) });
  assert.throws(() => reconcilePlanningSnapshot(snapshot, projections, () => after, () => after), /does not match/);
});

test('Commerce owns offline inventory reconciliation for projected modules', () => {
  const plan = { files: ['public/local-first/csv.mjs'] };
  const calls = [];
  reconcileCommerceAssets('/consumer', plan, (_root, executable, ...args) => {
    calls.push([executable, ...args]);
    return executable === 'node' ? '["src/local-first/worker.ts"]' : '';
  });
  assert.deepEqual(calls, [
    ['node', 'scripts/local-first-release/reconcile-owner-assets.mjs', '--write', 'public/local-first/csv.mjs'],
    ['git', 'ls-files', '--error-unmatch', '--', 'src/local-first/worker.ts'],
  ]);
  assert.deepEqual(plan.files, ['public/local-first/csv.mjs', 'src/local-first/worker.ts']);
  assert.throws(() => reconcileCommerceAssets('/consumer', plan, () => '["src/../other"]'), /Invalid/u);
});

test('only an enrolled consumer has its archive-pinned package moved', () => {
  const name = 'agentic-design-system', older = 'a'.repeat(40), listed = 'b'.repeat(40), newer = 'c'.repeat(40);
  const archive = (owner, revision) => `https://codeload.github.com/huijoohwee/${owner}/tar.gz/${revision}`;
  const integrity = `sha512-${'A'.repeat(86)}==`;
  const consumer = (revision, entry = {}) => {
    const dependencies = { [name]: archive(name, revision), 'agentic-geo': archive('agentic-geo', older) };
    return [{ dependencies }, { packages: { '': { dependencies }, [`node_modules/${name}`]: { resolved: archive(name, revision), integrity, ...entry } } }];
  };
  const catalog = { pins: { [name]: listed, 'agentic-geo': listed } }, order = [older, listed, newer];
  const isAncestor = (_name, from, to) => order.includes(from) && order.includes(to) && order.indexOf(from) < order.indexOf(to);
  const plan = (revision, entry, repository = 'agentic-graph', ancestor = isAncestor) => planEnrolledPackages(...consumer(revision, entry), catalog, ancestor, repository);

  const [change, ...others] = plan(older);
  assert.deepEqual([change.name, change.spec, change.next, others.length], [name, archive(name, older), archive(name, listed), 0]);
  assert.deepEqual(plan(listed), []);
  assert.deepEqual(plan(newer), [], 'a consumer moved ahead by hand keeps its version');
  for (const repository of ['agentic-canvas-os', 'agentic-gateway']) assert.deepEqual(plan(older, {}, repository), [change]);
  for (const repository of ['agentic-sheets', 'constructor', null]) assert.deepEqual(plan(older, {}, repository), [], 'other consumers keep their archive pins');
  assert.throws(() => plan(older, {}, 'agentic-graph', () => false), /not an owner advance/u);
  for (const entry of [{ integrity: undefined }, { integrity: 'sha1-x' }, { resolved: archive(name, listed) }, { resolved: 'https://example.invalid/#' + older }])
    assert.throws(() => plan(older, entry), /Invalid enrolled/u);
  for (const revision of ['main', older.slice(1), older + '?x']) assert.throws(() => plan(revision), /Invalid enrolled/u);

  const views = '@agentic-base/views-react', dependencies = { [views]: archive('agentic-base', older) }, asked = [];
  const viewLock = { packages: { '': { dependencies }, [`node_modules/${views}`]: { resolved: dependencies[views], integrity } } };
  const planViews = pins => planEnrolledPackages({ dependencies }, viewLock, { pins }, (owner, ...revisions) => { asked.push(owner); return isAncestor(owner, ...revisions); }, 'agentic-graph');
  assert.deepEqual(planViews({ 'agentic-base': listed }), [], 'the catalog alone never moves it');
  assert.deepEqual(planViews({ 'agentic-base': listed, [views]: listed }).map(row => [row.name, row.next]), [[views, archive('agentic-base', listed)]]);
  assert.deepEqual([...new Set(asked)], ['agentic-base'], 'history is checked in the repository, not under the package name');

  const [manifest] = consumer(older);
  manifest.devDependencies = { 'agentic-os': archive('agentic-os', listed) };
  const decide = repository => selectChangedConsumers([repository], '', listed, () => manifest)[0];
  assert.deepEqual(['agentic-graph', 'agentic-canvas-os', 'agentic-gateway', 'agentic-sheets'].map(repository => decide(repository).reason),
    ['enrolled-package-drift', 'enrolled-package-drift', 'enrolled-package-drift', 'current']);
  assert.equal(enrolledPackageDrift(manifest, catalog), false);
});
