import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkInputResolver, checkInputs, references, selectTests, TEST_SUITE_LIMIT, validateContracts } from '../bin/agentic-os-test-impact.mjs';
import { snapshot, LIMITS } from '../bin/agentic-os-test-inputs.mjs';
import { writeReceipt } from '../bin/agentic-os-test-receipt.mjs';

test('expanded suite receipts retain all results inside the unchanged byte cap', t => {
  const directory = mkdtempSync(join(tmpdir(), 'compact-test-receipt-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const value = { authority: false, results: Array.from({ length: 1800 }, (_, index) => ({ name: `suite-${index}`, passed: true, tests: 1 })) };
  assert.ok(Buffer.byteLength(JSON.stringify(value, null, 2)) > LIMITS.receiptBytes);
  assert.ok(Buffer.byteLength(JSON.stringify(value)) < LIMITS.receiptBytes);
  writeReceipt(directory, 'last.json', value);
  const bytes = readFileSync(join(directory, 'last.json'));
  assert.ok(bytes.length <= LIMITS.receiptBytes); assert.deepEqual(JSON.parse(bytes), value);
  assert.throws(() => writeReceipt(directory, 'last.json', { data: 'x'.repeat(LIMITS.receiptBytes) }), /byte-budget/);
  assert.deepEqual(JSON.parse(readFileSync(join(directory, 'last.json'))), value);
});

const file = text => ({ text, digest: text, mode: '100644' });
function fixture() {
  const contracts = { schema: 'agentic-os/test-impact-contracts/v1',
    sentinels: ['safety.test.mjs'], packaging: ['package.test.mjs'], broad: ['package.json', 'test/impact-contracts.json', 'docs/adlc-runtime-rules.md'],
    rules: [{ id: 'documents', inputs: ['docs/'], tests: ['docs.test.mjs'] }], dependencies: {} };
  const entries = {
    'package.json': JSON.stringify({ exports: { './public': './src/a.mjs' } }),
    'test/impact-contracts.json': JSON.stringify(contracts),
    'src/a.mjs': 'export const value = 1;', 'src/b.mjs': "export { value } from './a.mjs';",
    'src/isolated.mjs': 'export const other = 1;', 'docs/a.md': 'description',
    '__tests__/safety.test.mjs': '', '__tests__/docs.test.mjs': '', '__tests__/package.test.mjs': '',
    '__tests__/a.test.mjs': "import { value } from '../src/b.mjs';",
    '__tests__/public.test.mjs': "await import('agentic-os/public');",
    '__tests__/isolated.test.mjs': "import '../src/isolated.mjs';",
    '__tests__/other.test.mjs': '', '__tests__/more.test.mjs': '',
  };
  const before = new Map(Object.entries(entries).map(([path, text]) => [path, file(text)]));
  return { before, after: new Map(before), contracts };
}
const paths = plan => plan.suites.map(suite => suite.path);

test('basename lookup retains ambiguous old and new inputs without leaking between snapshots', () => {
  const f = fixture(), suite = '__tests__/other.test.mjs';
  for (const files of [f.before, f.after]) {
    files.set(suite, file("readFileSync(join(root, folder, 'shared.json'))"));
    files.set('one/shared.json', file('1'));
  }
  f.before.set('old/shared.json', file('2'));
  f.after.set('new/shared.json', file('3'));
  for (const path of ['one/shared.json', 'old/shared.json', 'new/shared.json']) {
    const plan = selectTests({ ...f, changed: [path] });
    assert.equal(plan.mode, 'affected');
    assert.ok(paths(plan).includes(suite));
  }
  const inputs = checkInputResolver(f.after)(suite).paths;
  assert.ok(inputs.includes('new/shared.json') && !inputs.includes('old/shared.json'));
});
test('broad plans retain every obligation and result within the receipt cap under dense dependencies', t => {
  const f = fixture();
  const sources = Array.from({ length: 64 }, (_, i) => `src/shared-${i}.mjs`);
  for (const source of sources) f.after.set(source, file('export const value = 1;'));
  const imports = sources.map(source => `import '../${source}';`).join('\n');
  for (let i = 0; i < 180; i++) f.after.set(`__tests__/dense-${i}.test.mjs`, file(imports));
  const plan = selectTests({ ...f, changed: ['package.json', ...sources] });
  assert.equal(plan.mode, 'broad');
  assert.ok(plan.reasons.includes('selector-or-command:package.json'));
  assert.deepEqual(paths(plan), [...f.after.keys()].filter(p => /^__tests__\/[^/]+\.test\.mjs$/.test(p)).sort());
  assert.deepEqual(plan.stages[1].tests, ['__tests__/package.test.mjs']);
  assert.ok(plan.suites.every(suite => suite.reasons.includes('broad-impact')));
  const value = { schema: 'agentic-os/test-receipt/v2', authority: false, plan,
    results: plan.suites.map(suite => ({ name: suite.path, stage: suite.stage, exitCode: 0,
      reason: null, elapsedMs: 100, outputDigest: 'a'.repeat(64), log: 'check-' + 'b'.repeat(24) + '.log',
      counts: { tests: 1, pass: 1, fail: 0, cancelled: 0, skipped: 0, todo: 0 },
      reused: false, validatedAt: 1 })) };
  const directory = mkdtempSync(join(tmpdir(), 'dense-suite-receipt-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  writeReceipt(directory, 'last.json', value);
  const bytes = readFileSync(join(directory, 'last.json'));
  assert.ok(bytes.length <= LIMITS.receiptBytes);
  assert.deepEqual(JSON.parse(bytes), value);
  assert.equal(JSON.parse(bytes).results.length, plan.available);
});

test('transitive imports, re-exports and package exports select consumers without unrelated packaging', () => {
  const f = fixture(), plan = selectTests({ ...f, changed: ['src/a.mjs'] });
  assert.equal(plan.mode, 'affected');
  assert.deepEqual(paths(plan), ['__tests__/a.test.mjs', '__tests__/public.test.mjs', '__tests__/safety.test.mjs']);
  assert.deepEqual(plan.stages[1].tests, []);
  assert.ok(plan.suites.find(s => s.path === '__tests__/a.test.mjs').reasons.includes('dependency:src/a.mjs'));
});
test('removed imports and deleted/renamed source retain old consumers', () => {
  const f = fixture(); f.after.delete('src/a.mjs');
  f.after.set('src/b.mjs', file("export { value } from './renamed.mjs';"));
  f.after.set('src/renamed.mjs', file('export const value = 2;'));
  const plan = selectTests({ ...f, changed: ['src/a.mjs', 'src/b.mjs', 'src/renamed.mjs'] });
  assert.ok(paths(plan).includes('__tests__/a.test.mjs'));
  assert.ok(paths(plan).includes('__tests__/public.test.mjs'));
});
test('documents use explicit contracts and changed tests run directly', () => {
  const f = fixture();
  const plan = selectTests({ ...f, changed: ['docs/a.md', '__tests__/isolated.test.mjs'] });
  assert.deepEqual(paths(plan), ['__tests__/docs.test.mjs', '__tests__/isolated.test.mjs', '__tests__/safety.test.mjs']);
});
test('universal ADLC contract changes use the shared-contract gate', () => {
  const f = fixture(), plan = selectTests({ ...f, changed: ['docs/adlc-runtime-rules.md'] });
  assert.equal(plan.mode, 'broad');
  assert.ok(plan.reasons.includes('shared-contract:docs/adlc-runtime-rules.md'));
  assert.equal(plan.suites.length, plan.available);
});
test('unmapped paths, shared configuration and opaque affected code broaden with a reason', () => {
  for (const changed of [['new.dat'], ['package.json']]) {
    const f = fixture(), plan = selectTests({ ...f, changed });
    assert.equal(plan.mode, 'broad'); assert.equal(plan.suites.length, plan.available);
    assert.ok(plan.reasons.some(reason => reason.endsWith(changed[0])));
  }
  const f = fixture(); f.after.set('src/b.mjs', file('await import(computedPath);'));
  const plan = selectTests({ ...f, changed: ['src/b.mjs'] });
  assert.ok(plan.reasons.includes('opaque-dependency:src/b.mjs'));
  const elsewhere = selectTests({ ...f, changed: ['src/isolated.mjs'] });
  assert.equal(elsewhere.mode, 'broad', 'an opaque loader may consume a changed file without a static edge');
});

test('known package script edits stay on their owning suites; other package edits remain broad', () => {
  const f = fixture();
  for (const name of ['doctor-start-regressions.test.mjs', 'release-common-complete.test.mjs', 'runtime-budgets.test.mjs'])
    f.after.set(`__tests__/${name}`, file(''));
  const contract = { ...f.contracts, dependencies: Object.fromEntries(
    ['doctor-start-regressions.test.mjs', 'release-common-complete.test.mjs', 'runtime-budgets.test.mjs']
      .map(name => [`__tests__/${name}`, ['package.json']])) };
  f.after.set('test/impact-contracts.json', file(JSON.stringify(contract)));
  const previous = JSON.parse(f.before.get('package.json').text);
  previous.scripts = { end: 'old-end', 'instruction-audit': 'old-audit' };
  const current = { ...previous, scripts: { ...previous.scripts, end: 'new-end', 'instruction-audit': 'new-audit' } };
  f.before.set('package.json', file(JSON.stringify(previous)));
  f.after.set('package.json', file(JSON.stringify(current)));
  const targeted = selectTests({ ...f, changed: ['package.json'] });
  assert.equal(targeted.mode, 'affected');
  for (const name of ['doctor-start-regressions.test.mjs', 'release-common-complete.test.mjs', 'runtime-budgets.test.mjs'])
    assert.ok(paths(targeted).includes(`__tests__/${name}`));
  assert.ok(!targeted.suites.some(suite => suite.reasons.includes('broad-impact')));

  const metadata = { ...current, name: 'unrelated-metadata-change' };
  f.after.set('package.json', file(JSON.stringify(metadata)));
  const broad = selectTests({ ...f, changed: ['package.json'] });
  assert.equal(broad.mode, 'broad');
  assert.ok(broad.reasons.includes('selector-or-command:package.json'));
});
test('no changes still runs safety sentinels, while all selects every suite', () => {
  const f = fixture();
  assert.deepEqual(paths(selectTests({ ...f, changed: [] })), ['__tests__/safety.test.mjs']);
  const all = selectTests({ ...f, changed: [], forceAll: true });
  assert.equal(all.suites.length, all.available); assert.deepEqual(all.reasons, ['explicit-all']);
});
test('suite inventory admits 262 suites and blocks the next one', () => {
  const f = fixture(), suites = [...f.after.keys()].filter(path => /^__tests__\/[^/]+\.test\.mjs$/u.test(path));
  assert.equal(TEST_SUITE_LIMIT, 262);
  for (let index = suites.length; index < TEST_SUITE_LIMIT; index++)
    f.after.set(`__tests__/budget-${index}.test.mjs`, file(''));
  const accepted = selectTests({ ...f, changed: ['unmapped'] });
  assert.equal(accepted.available, TEST_SUITE_LIMIT);
  assert.equal(accepted.suites.length, TEST_SUITE_LIMIT);
  f.after.set('__tests__/budget-over-limit.test.mjs', file(''));
  assert.throws(() => selectTests({ ...f, changed: [] }), /blocked-test-suite-inventory/u);
});
test('contract drift and missing suites cannot silently remove obligations', () => {
  const f = fixture();
  assert.throws(() => validateContracts({ ...f.contracts, sentinels: [] }, f.after), /contracts/);
  assert.throws(() => validateContracts({ ...f.contracts, packaging: ['missing.test.mjs'] }, f.after), /contracts/);
  assert.throws(() => validateContracts({ ...f.contracts, unexpected: true }, f.after), /contracts/);
  assert.throws(() => validateContracts({ ...f.contracts, dependencies: { 'src/a.mjs': ['../escape'] } }, f.after), /contracts/);
});
test('literal process paths and split basenames add dependencies conservatively', () => {
  const f = fixture();
  const result = references('__tests__/other.test.mjs', "spawn(node, ['src/a.mjs']); join(root, 'src', 'isolated.mjs')", f.after);
  assert.ok(result.dependencies.has('src/a.mjs')); assert.ok(result.dependencies.has('src/isolated.mjs'));
});
test('mixed quotes and query/fragment imports cannot hide a module dependency', () => {
  const f = fixture();
  for (const text of [
    'const description="don\'t omit"; import "./a.mjs";',
    'await import("./a.mjs?instance=1#copy");',
    'export { value } from "./a.mjs";',
  ]) assert.ok(references('src/b.mjs', text, f.after).dependencies.has('src/a.mjs'), text);
  assert.ok(references('src/b.mjs', 'await import("missing-package")', f.after).unresolved.length);
});
test('actual source covers known budget/packaging regressions and preserves a small independent module', () => {
  const root = fileURLToPath(new URL('..', import.meta.url)), s = snapshot({ root, base: 'HEAD' });
  const select = changed => selectTests({ before: s.after, after: s.after, changed });
  assert.equal(checkInputs(s.after, '__tests__/canonical-sync-delta.test.mjs').scope, 'inputs');
  const fleet = select(['bin/agentic-os-fleet.mjs']);
  assert.ok(paths(fleet).includes('__tests__/fleet.test.mjs'));
  assert.ok(paths(fleet).includes('__tests__/mcp-server.test.mjs'));
  assert.ok(paths(fleet).includes('__tests__/space-path-entrypoints.test.mjs'));
  const localReview = select(['bin/agentic-os-review.mjs']);
  assert.equal(localReview.mode, 'affected');
  assert.ok(paths(localReview).includes('__tests__/model-providers.test.mjs'));
  assert.ok(localReview.suites.length < localReview.available / 3);
  const dirtyRefresh = selectTests({ before: s.before, after: s.after,
    changed: ['bin/agentic-os-provider-refresh-dirty.mjs'] });
  assert.equal(dirtyRefresh.mode, 'affected');
  assert.ok(paths(dirtyRefresh).includes('__tests__/provider-lane-rebind.test.mjs'));
  assert.ok(dirtyRefresh.suites.length < dirtyRefresh.available / 3);
  const independent = select(['runtime/cache-context.mjs']);
  assert.ok(paths(independent).includes('__tests__/cache-context.test.mjs'));
  assert.ok(independent.suites.length < independent.available / 3);
  assert.deepEqual(independent.stages[1].tests, []);
  const docs = select(['docs/adlc-runtime-rules.md']);
  assert.ok(paths(docs).includes('__tests__/runtime-budgets.test.mjs'));
  assert.ok(paths(docs).includes('__tests__/packed-setup.test.mjs'));
  const hook = select(['.githooks/pre-push']); assert.equal(hook.suites.length, hook.available);
  const contract = JSON.parse(readFileSync(new URL('../test/impact-contracts.json', import.meta.url)));
  assert.ok(contract.packaging.includes('space-path-entrypoints.test.mjs'));
});

test('reviewed lazy entrypoints select their route owners and bind deferred bytes', () => {
  const root = fileURLToPath(new URL('..', import.meta.url)), source = snapshot({ root, base: 'HEAD' });
  const contract = JSON.parse(source.after.get('test/impact-contracts.json').text);
  const select = changed => selectTests({ before: source.after, after: source.after, changed });
  const inputs = checkInputResolver(source.after);
  for (const edge of contract.deferred) {
    const impact = select([edge.dependency]);
    for (const name of edge.tests) {
      assert.ok(paths(impact).includes(`__tests__/${name}`));
      assert.ok(inputs(`__tests__/${name}`).paths.includes(edge.dependency));
    }
  }
  const admission = select(['bin/agentic-os-admission.mjs']);
  const admissionOwners = contract.deferred.find(edge => edge.dependency === 'bin/agentic-os-admission.mjs').tests
    .map(name => `__tests__/${name}`);
  assert.ok(admissionOwners.every(path => paths(admission).includes(path)));
  assert.ok(paths(admission).includes('__tests__/release-common-complete.test.mjs'),
    'CLI subprocess consumers stay in the conservative dependency impact');
  assert.ok(checkInputs(source.after, '__tests__/doctor-start-regressions.test.mjs').paths
    .includes('bin/agentic-os-admission.mjs'));
  assert.ok(checkInputs(source.after, '__tests__/release-common-complete.test.mjs').paths
    .includes('bin/agentic-os-admission.mjs'));

  const alignment = select(['bin/agentic-os-lane-alignment.mjs']);
  assert.ok(paths(alignment).includes('__tests__/lane-alignment.test.mjs'));
  assert.ok(paths(alignment).includes('__tests__/provider-lane-rebind.test.mjs'));
  assert.ok(paths(alignment).includes('__tests__/release-common-complete.test.mjs'),
    'CLI subprocess coverage stays conservative across the lazy route');
  assert.ok(!paths(alignment).includes('__tests__/admission-economy.test.mjs'),
    'the provider-refresh route must not pull every general CLI consumer');

  const docs = select(['docs/START-WORKFLOW.md']);
  assert.ok(paths(docs).includes('__tests__/runtime-budgets.test.mjs'));
  assert.ok(paths(docs).includes('__tests__/composition-runtime-check.test.mjs'));
  assert.ok(!paths(docs).includes('__tests__/workspace-startup.test.mjs'));
  assert.throws(() => validateContracts({ ...contract, deferred: [{
    importer: 'bin/agentic-os.mjs', dependency: 'bin/agentic-os-argv.mjs', tests: ['admission-economy.test.mjs'],
  }] }, source.after), /contracts/);
  const deferred = { ...contract, deferred: [...(contract.deferred ?? []), {
    importer: 'bin/agentic-os.mjs', dependency: 'bin/agentic-os-pin.mjs', tests: ['clonability.test.mjs'],
  }] };
  const after = new Map(source.after); after.set('test/impact-contracts.json', file(JSON.stringify(deferred)));
  const pin = selectTests({ before: after, after, changed: ['bin/agentic-os-pin.mjs'] });
  assert.ok(paths(pin).includes('__tests__/clonability.test.mjs'));
  assert.ok(!paths(pin).includes('__tests__/lane-rebind.test.mjs'));
});

test('150 mapped planning edits select document checks without path-count escalation', () => {
  const f = fixture(), changed = [];
  for (let i = 0; i < 150; i++) {
    const path = `docs/plan-${i}.md`; changed.push(path);
    f.after.set(path, file('---\ndoc_type: "PRD-TAD-ADR-MVP-GTM"\n---\n'));
  }
  const plan = selectTests({ ...f, changed });
  assert.equal(plan.mode, 'affected');
  assert.deepEqual(paths(plan), ['__tests__/docs.test.mjs', '__tests__/safety.test.mjs']);
  assert.deepEqual(plan.reasons, []);
});
test('high affected coverage preserves explicit selection without adding unrelated suites', () => {
  const f = fixture(), changed = [...f.after.keys()].filter(path => path.startsWith('__tests__/') && !path.includes('package'));
  const plan = selectTests({ ...f, changed });
  assert.equal(plan.mode, 'affected'); assert.equal(plan.suites.length, 7);
  assert.ok(!paths(plan).includes('__tests__/package.test.mjs'));
});
test('check inputs include transitive and declared file inputs; unknown discovery stays conservative', () => {
  const f = fixture();
  assert.deepEqual(checkInputs(f.after, '__tests__/a.test.mjs').paths,
    ['__tests__/a.test.mjs', 'src/a.mjs', 'src/b.mjs']);
  assert.ok(checkInputs(f.after, '__tests__/docs.test.mjs').paths.includes('docs/a.md'));
  assert.equal(checkInputs(f.after, '__tests__/package.test.mjs').scope, 'repository');
  f.after = new Map(f.after); f.after.set('__tests__/other.test.mjs', file('readdirSync(root)'));
  assert.equal(checkInputs(f.after, '__tests__/other.test.mjs').scope, 'repository');
});

test('reviewed pure checks bind their dependency closure; package commands remain repository scoped', () => {
  const f = fixture(); f.contracts.isolated = ['a.test.mjs'];
  f.after.set('test/impact-contracts.json', file(JSON.stringify(f.contracts)));
  f.after.set('src/a.mjs', file("import fs from 'node:fs'; export const unusedReader=fs.readFileSync;"));
  assert.equal(checkInputs(f.after, '__tests__/a.test.mjs').scope, 'inputs');
  f.after.set('__tests__/a.test.mjs', file("execFileSync('npm', ['pack']);"));
  assert.equal(checkInputs(f.after, '__tests__/a.test.mjs').scope, 'repository');
  f.after.set('__tests__/a.test.mjs', file('import(unknown);'));
  assert.equal(checkInputs(f.after, '__tests__/a.test.mjs').scope, 'repository');
  assert.throws(() => validateContracts({ ...f.contracts, isolated: ['missing.test.mjs'] }, f.after), /contracts/);
});

test('code examples in data assets bind bytes without pretending to execute discovery', () => {
  const f = fixture();
  f.after.set('src/a.mjs', file("export const doc = new URL('../docs/a.md', import.meta.url);"));
  f.after.set('docs/a.md', file("Example: readFileSync(root); npm 'pack'; import 'node:fs';"));
  const input = checkInputs(f.after, '__tests__/a.test.mjs');
  assert.equal(input.scope, 'inputs'); assert.ok(input.paths.includes('docs/a.md'));
  f.after.set('src/a.mjs', file("import 'node:fs'; export const doc = readFileSync(path);"));
  assert.equal(checkInputs(f.after, '__tests__/a.test.mjs').scope, 'repository');
});

test('completion-close declares its computed inputs: unrelated docs skip it and every other opaque suite still runs', () => {
  const root = fileURLToPath(new URL('..', import.meta.url)), s = snapshot({ root, base: 'HEAD' });
  const T = '__tests__/completion-close.test.mjs', select = changed => paths(selectTests({ before: s.after, after: s.after, changed }));
  const declared = JSON.parse(s.after.get('test/impact-contracts.json').text).dependencies[T];
  // The only opaque cause is the `${source}/...` loads; every one must be declared, with the unparsed .js and package.json reads.
  assert.deepEqual(references(T, s.after.get(T).text, s.after).unresolved, ['computed-module-load']);
  const loads = [...s.after.get(T).text.matchAll(/import\(`\$\{source\}\/([^`]+)`\)/gu)].map(match => match[1]);
  assert.ok(loads.length >= 4);
  for (const load of loads) assert.ok(declared.includes(load), `undeclared computed load ${load}`);
  for (const input of ['runtime/agents/running-agent-contract.js', 'package.json']) assert.ok(declared.includes(input), input);
  // (a) documents no loaded module names stop selecting it.
  for (const doc of ['docs/LANE.md', 'docs/EVIDENCE.md', 'guides/FORK.md', 'guides/CACHE.md'])
    assert.ok(!select([doc]).includes(T), `${doc} must not select completion-close`);
  // (b) every declared input, and a module only its static imports reach, still selects it.
  for (const input of [...declared, 'src/cleanup.mjs']) assert.ok(select([input]).includes(T), `${input} must select completion-close`);
  // (c) narrowing is approved for this suite only: every other opaque suite stays selected by an unrelated diff.
  const opaque = [...s.after.keys()].filter(path => /^__tests__\/[^/]+\.test\.mjs$/u.test(path) && path !== T
    && references(path, s.after.get(path).text, s.after, JSON.parse(s.after.get('package.json').text).exports).unresolved.length
    && !Object.hasOwn(JSON.parse(s.after.get('test/impact-contracts.json').text).dependencies, path));
  assert.ok(opaque.length >= 13);
  const unrelated = select(['docs/LANE.md']);
  for (const path of opaque) assert.ok(unrelated.includes(path), `${path} must stay selected`);
});

test('README.md is inert in the authority-cli fixture: its fake tree entries stop pulling in fixture consumers, real readers and packaging stay', () => {
  const root = fileURLToPath(new URL('..', import.meta.url)), s = snapshot({ root, base: 'HEAD' });
  const FIXTURE = '__tests__/fixtures/authority-cli-fixture.mjs', contracts = JSON.parse(s.after.get('test/impact-contracts.json').text);
  const budgetPath = 'bin/agentic-os-doc-budget.mjs', authorityPaths = 'src/autonomy-class.mjs';
  const select = changed => selectTests({ before: s.after, after: s.after, changed }).suites.map(suite => suite.path);
  // The edge is a real quoted path in the fixture (fake git tree entries); a stale declaration must fail loud.
  assert.deepEqual(contracts.inert, { [FIXTURE]: ['README.md'], [authorityPaths]: ['AGENTS.md', budgetPath] });
  assert.ok(references(FIXTURE, s.after.get(FIXTURE).text, s.after).dependencies.has('README.md'));
  assert.throws(() => validateContracts({ ...contracts, inert: { [FIXTURE]: ['AGENTS.md'] } }, s.after), /contracts/);
  assert.throws(() => validateContracts({ ...contracts, inert: [] }, s.after), /contracts/);
  // The fixture does not read the file, so README.md edits skip fixture-only consumers.
  const readme = select(['README.md']);
  for (const name of ['authority-cli', 'admission-economy', 'cleanup', 'lane-alignment'])
    assert.ok(!readme.includes(`__tests__/${name}.test.mjs`), `${name} must not depend on README.md`);
  // Packaged README, direct readers and opaque suites still run.
  for (const name of ['packed-setup', 'clonability', 'public-api', 'runtime-budgets', 'readiness-proof', 'published-surface', 'storage'])
    assert.ok(readme.includes(`__tests__/${name}.test.mjs`), `${name} must stay selected by README.md`);
  // The hub itself is untouched: editing the fixture still selects every consumer.
  const hub = select([FIXTURE]);
  for (const name of ['authority-cli', 'hook-runtime-trust', 'packed-setup', 'admission-economy'])
    assert.ok(hub.includes(`__tests__/${name}.test.mjs`), `${name} must stay selected by the fixture`);
  // Closed input and import contracts bound documentation checks while opaque
  // suites and unrelated broad source hubs retain their conservative coverage.
  assert.deepEqual(contracts.closed, [{ importer: 'bin/agentic-os-tests.mjs', dependency: budgetPath,
    tests: ['command-resource-observation.test.mjs', 'test-inputs.test.mjs', 'test-runner.test.mjs'] }]);
  const promptSuites = select(['AGENTS.md']), budgetSuites = select([budgetPath]);
  assert.ok(promptSuites.length < 30, 'AGENTS.md must stay inside its closed suite set');
  assert.ok(budgetSuites.length < 30, `${budgetPath} must stay inside its closed suite set`);
  for (const name of ['evidence-doc', 'runtime-budgets', 'space-path-entrypoints', 'test-impact',
    'command-resource-observation', 'test-inputs', 'test-runner'])
    assert.ok(promptSuites.includes(`__tests__/${name}.test.mjs`), `${name} must stay selected for AGENTS.md`);
  for (const name of ['runtime-budgets', 'readiness-proof', 'space-path-entrypoints', 'test-impact',
    'command-resource-observation', 'test-inputs', 'test-runner'])
    assert.ok(budgetSuites.includes(`__tests__/${name}.test.mjs`), `${name} must stay selected for ${budgetPath}`);
  assert.ok(select(['src/cleanup.mjs']).length >= 100, 'unbounded source hubs must retain broad coverage');
});
