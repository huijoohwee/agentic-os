import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { failureReport, localConcurrency, parseArguments, runTests, validationChecks, runCheckPool, boundCiCoverage } from '../bin/agentic-os-tests.mjs';
import { LIMITS, snapshot } from '../bin/agentic-os-test-inputs.mjs';
import { executeCommand, lockReceipts, receiptDirectory, previousCheck, writeReceipt } from '../bin/agentic-os-test-receipt.mjs';
import { createRepositoryProfile } from '../src/governance.mjs';
import { collectWorkflowValue, readSelectedWorkflow, releaseWorkflowAllocation, startWorkflow, workflowPaths } from '../bin/agentic-os-workflow.mjs';

function fixture(t, { evaluator = 'node -e "process.exit(0)"', body = '', workflow = false } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), workflow ? 'workflow-runner-' : 'test runner ')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid');
  mkdirSync(join(root, 'test')); mkdirSync(join(root, '__tests__'));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ type: 'module', scripts: { evals: evaluator } }));
  writeFileSync(join(root, 'test/impact-contracts.json'), JSON.stringify({ schema: 'agentic-os/test-impact-contracts/v1',
    sentinels: ['small.test.mjs'], packaging: [], broad: ['package.json'], rules: [], dependencies: {} }));
  writeFileSync(join(root, '__tests__/small.test.mjs'), `import test from 'node:test'; test('behavior', () => { ${body} });\n`);
  if (workflow) {
    writeFileSync(join(root, '.agentic-os.json'), JSON.stringify(createRepositoryProfile({ repository: 'github.com/example/test-runner',
      canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
      adapters: { repository: { id: 'git', version: '1' }, provider: null } })));
    writeFileSync(join(root, 'native-prd-tad-adr-mvp-gtm.md'), '# Native test-runner plan\n');
    git('config', '--local', 'agentic-os.workspaceRoot', join(root, '.git/workflow-workspace'));
  }
  git('add', '.'); git('commit', '-qm', 'base');
  const messages = [], invoke = extra => runTests(['affected', '--base=HEAD', ...(extra ?? [])], { root, out: text => messages.push(text) });
  const receipt = () => JSON.parse(readFileSync(join(receiptDirectory(root), 'last.json')));
  return { root, messages, invoke, receipt, git };
}
function declaredFixture(t, { blocked = false, memberId, ...options } = {}) {
  const f = fixture(t, { ...options, workflow: true }), repository = 'github.com/example/test-runner';
  const worktreeId = memberId ?? basename(f.root), revision = f.git('rev-parse', 'HEAD');
  const edges = [{ before: { memberId: worktreeId, phase: 'preparation' }, after: { memberId: worktreeId, phase: 'checks' } }];
  const execution = dependencies => ({ version: 1, checkoutLimit: 1, dependencies: { version: 1, edges: dependencies } });
  startWorkflow(f.root, repository, { revision, planningPath: 'native-prd-tad-adr-mvp-gtm.md', worktreeId,
    execution: execution(blocked ? edges : []) });
  const block = () => {
    const selected = readSelectedWorkflow(f.root, repository), workspace = workflowPaths(f.root, repository).workspace;
    return collectWorkflowValue(f.root, repository, { ...selected.manifest, execution: execution(edges),
      members: selected.manifest.members.map(row => ({ ...row, file: resolve(workspace, row.file) })),
      previous: { file: selected.path, digest: selected.digest } });
  };
  return { ...f, block };
}
function localEnvironment(t) {
  const keys = ['CI', 'GITHUB_ACTIONS', 'AGENTIC_OS_CI_RUN'];
  const before = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  t.after(() => { for (const key of keys)
    before[key] === undefined ? delete process.env[key] : process.env[key] = before[key]; });
}
test('options are explicit and reject unknown, duplicate and empty input', () => {
  assert.equal(parseArguments([]).mode, 'affected');
  for (const args of [['unknown'], ['affected', '--skip'], ['affected', '--base='],
    ['affected', '--base=a', '--base=b'], ['fast', '--fresh'], ['affected', '--ci-run=0']]) assert.throws(() => parseArguments(args));
  assert.equal(parseArguments(['affected', '--ci-run=42'])['ci-run'], '42');
});
test('shared-contract batches get a bounded window without extending single-suite timeouts', async t => {
  const f = fixture(t), pkg = JSON.parse(readFileSync(join(f.root, 'package.json'), 'utf8'));
  pkg.name = 'shared-contract-budget'; writeFileSync(join(f.root, 'package.json'), JSON.stringify(pkg));
  const messages = [];
  assert.equal(await runTests(['plan', '--base=HEAD'], { root: f.root, out: text => messages.push(text) }), 0);
  const plan = JSON.parse(messages[0]);
  assert.ok(plan.reasons.includes('shared-contract:package.json'));
  assert.equal(plan.cost.timeBudgetMs, 1_200_000);
  assert.equal(LIMITS.testMs, 540_000);
});
test('local concurrency is explicit, bounded and forbidden for fast/git', () => {
  assert.equal(parseArguments([]).concurrency, null, 'an unset width is chosen when the check runs');
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) assert.equal(parseArguments(['affected', `--concurrency=${n}`]).concurrency, n);
  for (const value of ['', '0', '9', '10', '1.5', '01', 'NaN'])
    assert.throws(() => parseArguments(['affected', `--concurrency=${value}`]));
  for (const args of [['affected', '--concurrency=1', '--concurrency=2'],
    ['affected', '--concurrency'], ['affected', '--parallel=1'], ['fast', '--concurrency=4'], ['git', '--concurrency=1']])
    assert.throws(() => parseArguments(args));
});
test('the local width follows spare cores while CI stays at exactly four', async t => {
  for (const [cores, width] of [[1, 4], [4, 4], [8, 4], [9, 5], [10, 6], [12, 8], [64, 8]])
    assert.equal(localConcurrency(cores), width);
  localEnvironment(t);
  const f = fixture(t), planned = async () => {
    const messages = [];
    assert.equal(await runTests(['plan', '--base=HEAD'], { root: f.root, out: text => messages.push(text) }), 0);
    return JSON.parse(messages[0]).cost.concurrency;
  };
  assert.equal(await planned(), localConcurrency());
  for (const key of ['CI', 'GITHUB_ACTIONS']) {
    process.env[key] = 'true';
    assert.equal(await planned(), 4);
    for (const width of [3, 5]) await assert.rejects(f.invoke([`--concurrency=${width}`]), /blocked-test-ci-concurrency/);
    delete process.env[key];
  }
});
test('serial execution reports its pool size and CI rejects reduced concurrency before effects', async t => {
  localEnvironment(t);
  const f = fixture(t);
  assert.equal(await f.invoke(['--concurrency=1']), 0);
  assert.equal(f.receipt().cost.concurrency, 1);
  assert.ok(f.messages.some(message => message.includes('concurrency 1;')));
  await assert.rejects(runTests(['affected', '--committed', '--fresh', '--concurrency=1'], { ci: true }), /blocked-test-ci-concurrency/);
  for (const key of ['CI', 'GITHUB_ACTIONS']) {
    process.env[key] = 'true';
    await assert.rejects(f.invoke(['--concurrency=2']), /blocked-test-ci-concurrency/);
    delete process.env[key];
  }
  const messages = [];
  assert.equal(await runTests(['plan', '--base=HEAD', '--concurrency=4'], { root: f.root, out: text => messages.push(text) }), 0);
  assert.equal(JSON.parse(messages[0]).cost.concurrency, 4);
});
test('only committed, workflow-bound CI can replace local execution; pending stays pending', async t => {
  localEnvironment(t);
  const f = fixture(t, { evaluator: 'node -e "process.exit(9)"' });
  const identity = snapshot({ root: f.root, base: 'HEAD' }).identity;
  const observation = { source: { revision: identity.headRevision, tree: identity.headTree },
    status: 'running', ci: { runId: 42 }, coverage: { scope: 'required-ci-checks',
      workflowPath: '.github/workflows/ci.yml', workflowId: 7, attempt: 1,
      checks: ['budgets', 'test'].map(name => ({ name, status: 'in_progress', conclusion: null })) } };
  assert.deepEqual(boundCiCoverage(identity, observation), { runId: 42, status: 'running', workflowId: 7, attempt: 1 });
  assert.equal(boundCiCoverage(identity, { ...observation, status: 'failed' }), null);
  assert.equal(boundCiCoverage({ ...identity, sourceDigest: 'dirty' }, observation), null);
  assert.equal(boundCiCoverage(identity, { ...observation, coverage: { scope: 'ci-workflow-timing' } }), null);
  assert.equal(boundCiCoverage(identity, { ...observation, coverage: { ...observation.coverage, workflowPath: 'other.yml' } }), null);
  assert.throws(() => boundCiCoverage(identity, { ...observation,
    source: { revision: 'a'.repeat(40), tree: identity.headTree } }), /blocked-ci-coverage-identity/u);
  const invoke = () => runTests(['affected', '--base=HEAD', '--ci-run=42'], {
    root: f.root, out: text => f.messages.push(text), ciObservation: observation });
  assert.equal(await invoke(), 2);
  assert.equal(f.receipt().outcome, 'waiting'); assert.deepEqual(f.receipt().results, []);
  assert.equal(f.receipt().cost.reused, 0);
  observation.status = 'passed';
  assert.equal(boundCiCoverage(identity, observation, ['__tests__/small.test.mjs']), null, 'timing and job labels are insufficient');
  observation.coverage.validation = { source: identity, suites: ['__tests__/small.test.mjs'] };
  observation.coverage.checks.forEach(check => Object.assign(check, { status: 'completed', conclusion: 'success' }));
  assert.equal(await invoke(), 0);
  assert.ok(f.receipt().results.every(result => result.reusedFrom === 'bound-ci'));
  observation.coverage.checks[0].conclusion = 'failure';
  assert.equal(boundCiCoverage(identity, observation), null);
  observation.coverage.checks.pop(); assert.equal(boundCiCoverage(identity, observation), null);
});

test('public npm entrypoints forward baseline options before executing any checks', async () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  for (const script of ['check', 'test', 'check:affected']) {
    const result = await executeCommand(root, 'npm', ['run', script, '--', '--base=-invalid']);
    assert.equal(result.exitCode, 1);
    assert.match(result.output, /blocked-test-ref/u, script);
    assert.doesNotMatch(result.output, /running evaluators|already-running/u);
  }
});
test('runner records commands, counts, byte identity, and reuses only the same local result', async t => {
  const env = { CI: process.env.CI, GITHUB_ACTIONS: process.env.GITHUB_ACTIONS };
  delete process.env.CI; delete process.env.GITHUB_ACTIONS;
  t.after(() => { for (const [key, value] of Object.entries(env)) value === undefined ? delete process.env[key] : process.env[key] = value; });
  const f = fixture(t);
  assert.equal(await f.invoke(), 0); const first = f.receipt();
  assert.equal(first.authority, false); assert.equal(first.results[1].counts.pass, 1);
  assert.deepEqual(first.results.map(result => result.name), ['evaluators', '__tests__/small.test.mjs']);
  assert.equal(first.identity.sourceDigest.length, 64); assert.equal(first.identity.environmentDigest.length, 64);
  assert.equal(await f.invoke(), 0); assert.ok(f.messages.some(message => message.startsWith('reused local check')));
  assert.equal(f.receipt().results[1].validatedAt, first.results[1].validatedAt, 'reuse cannot renew check lifetime');
  f.messages.length = 0; assert.equal(await f.invoke(['--fresh']), 0);
  assert.equal(f.messages.some(message => message.startsWith('reused')), false);
  process.env.CI = 'true'; f.messages.length = 0; assert.equal(await f.invoke(), 0);
  assert.equal(f.messages.some(message => message.startsWith('reused')), false);
});
test('stale, failed, tampered, incomplete and mismatched check receipts are rejected', async t => {
  const f = fixture(t); assert.equal(await f.invoke(['--fresh']), 0);
  const directory = receiptDirectory(f.root), check = validationChecks(snapshot({ root: f.root, base: 'HEAD' }), f.receipt().plan)[1];
  const valid = previousCheck(directory, check); assert.ok(valid);
  const reuse = value => { writeReceipt(directory, `${check.id}.json`, value); return previousCheck(directory, check); };
  assert.equal(reuse({ ...valid, finishedAt: Date.now() - 3_600_001 }), null);
  assert.equal(reuse({ ...valid, outcome: 'failed' }), null);
  const interrupted = { ...valid, outcome: 'failed', result: { ...valid.result, reason: 'timeout' } };
  writeReceipt(directory, `${check.id}.json`, interrupted);
  assert.equal(previousCheck(directory, check), null);
  assert.equal(previousCheck(directory, check, Date.now(), { allowFailure: true })?.result.reason, 'timeout');
  assert.equal(reuse({ ...valid, command: ['different'] }), null);
  assert.equal(reuse({ ...valid, result: { ...valid.result, counts: {} } }), null);
  assert.equal(reuse({ ...valid, authority: true }), null);
  writeReceipt(directory, `${check.id}.log`, 'altered diagnostics');
  assert.equal(reuse(valid), null);
});
test('cheap evaluator failure stops before behavior execution', async t => {
  const f = fixture(t, { evaluator: 'node -e "process.exit(9)"' });
  assert.equal(await f.invoke(), 1); const receipt = f.receipt();
  assert.equal(receipt.outcome, 'failed'); assert.equal(receipt.results.length, 1);
  assert.equal(receipt.results[0].exitCode, 9);
});
test('changed bytes during a passing test invalidate the result', async t => {
  const f = fixture(t);
  writeFileSync(join(f.root, '__tests__/small.test.mjs'),
    "import {writeFileSync} from 'node:fs'; import test from 'node:test'; test('mutates',()=>writeFileSync('drift.txt','changed'));\n");
  assert.equal(await f.invoke(), 1); assert.equal(f.receipt().outcome, 'blocked');
  assert.equal(f.receipt().error, 'blocked-test-input-drift');
});
test('concurrent calls cannot share or steal a worktree receipt', async t => {
  const f = fixture(t), directory = receiptDirectory(f.root), release = lockReceipts(directory);
  await assert.rejects(f.invoke(), /already-running/); release();
  assert.equal(await f.invoke(['--fresh']), 0);
});
test('command timeout, output overflow and missing executable fail with bounded diagnostics', async () => {
  const timeout = await executeCommand(process.cwd(), process.execPath,
    ['-e', 'setInterval(()=>{},1000)'], { timeoutMs: 100 });
  assert.equal(timeout.reason, 'timeout');
  const output = await executeCommand(process.cwd(), process.execPath,
    ['-e', 'process.stdout.write("x".repeat(10000))'], { outputBytes: 100 });
  assert.equal(output.reason, 'output-budget'); assert.ok(Buffer.byteLength(output.output) <= 100);
  const missing = await executeCommand(process.cwd(), '/nonexistent/agentic-test-executable', []);
  assert.equal(missing.reason, 'spawn-failed');
});

test('an unrelated committed document delta reuses a bounded check but reruns its changed inputs', async t => {
  const env = { CI: process.env.CI, GITHUB_ACTIONS: process.env.GITHUB_ACTIONS };
  delete process.env.CI; delete process.env.GITHUB_ACTIONS;
  t.after(() => { for (const [key, value] of Object.entries(env)) value === undefined ? delete process.env[key] : process.env[key] = value; });
  const f = fixture(t);
  assert.equal(await f.invoke(), 0); const original = f.receipt().results[1].validatedAt;
  writeFileSync(join(f.root, 'unrelated.md'), '# Documentation'); f.git('add', '.'); f.git('commit', '-qm', 'docs');
  assert.equal(await f.invoke(), 0);
  assert.equal(f.receipt().results[1].reused, true);
  assert.equal(f.receipt().results[1].validatedAt, original);
  writeFileSync(join(f.root, '__tests__/small.test.mjs'), "import test from 'node:test'; test('new behavior',()=>{});\n");
  assert.equal(await f.invoke(), 0); assert.equal(f.receipt().results[1].reused, false);
});
test('plans explain coverage, reuse and measured/default cost without executing evaluators', async t => {
  const f = fixture(t, { evaluator: 'node -e "process.exit(9)"' });
  const messages = [];
  assert.equal(await runTests(['plan', '--base=HEAD'], { root: f.root, out: text => messages.push(text) }), 0);
  const plan = JSON.parse(messages[0]);
  assert.equal(plan.cost.selected, 1); assert.equal(plan.cost.skipped, 0);
  assert.ok(plan.cost.estimatedCommandMs > 0);
  assert.equal(plan.checks[0].estimateSource, 'default-budget-estimate');
  assert.ok(plan.suites[0].reasons.includes('safety-sentinel'));
});

test('passing siblings survive a failed batch and only the corrected check reruns', async t => {
  const env = { CI: process.env.CI, GITHUB_ACTIONS: process.env.GITHUB_ACTIONS };
  delete process.env.CI; delete process.env.GITHUB_ACTIONS;
  t.after(() => { for (const [key, value] of Object.entries(env)) value === undefined ? delete process.env[key] : process.env[key] = value; });
  const f = fixture(t);
  writeFileSync(join(f.root, '__tests__/failure.test.mjs'), "import test from 'node:test'; test('failure',()=>{throw Error('expected')});\n");
  assert.equal(await f.invoke(), 1);
  const passed = f.receipt().results.find(result => result.name === '__tests__/small.test.mjs');
  assert.equal(passed.exitCode, 0);
  writeFileSync(join(f.root, '__tests__/failure.test.mjs'), "import test from 'node:test'; test('fixed',()=>{});\n");
  assert.equal(await f.invoke(), 0);
  assert.equal(f.receipt().results.find(result => result.name === passed.name).reused, true);
  assert.equal(f.receipt().results.find(result => result.name === '__tests__/failure.test.mjs').reused, false);
});

test('one round names every broken suite, in every stage, and shows only their failing tests', async t => {
  localEnvironment(t);
  const f = fixture(t), suite = (name, body) => writeFileSync(join(f.root, `__tests__/${name}.test.mjs`),
    `import test from 'node:test'; test('${name} fine', () => {}); ${body}\n`);
  const broken = name => suite(name, `test('${name} broken', () => { throw Error('${name} reason'); });`);
  for (const name of ['alpha', 'beta', 'packed']) broken(name);
  suite('omega', '');
  writeFileSync(join(f.root, 'test/impact-contracts.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(f.root, 'test/impact-contracts.json'))),
    packaging: ['packed.test.mjs'] }));
  assert.equal(await f.invoke(['--concurrency=1']), 1);
  const receipt = f.receipt(), exits = Object.fromEntries(receipt.results.map(result => [basename(result.name), result.exitCode]));
  assert.equal(receipt.outcome, 'failed');
  assert.deepEqual(exits, { evaluators: 0, 'alpha.test.mjs': 1, 'beta.test.mjs': 1, 'omega.test.mjs': 0, 'packed.test.mjs': 1, 'small.test.mjs': 0 });
  const printed = f.messages.join('\n');
  assert.equal(f.messages.at(-1), 'failed checks (3): __tests__/alpha.test.mjs __tests__/beta.test.mjs __tests__/packed.test.mjs');
  for (const name of ['alpha', 'beta', 'packed']) assert.match(printed, new RegExp(`${name} reason`, 'u'));
  assert.doesNotMatch(printed, /ok \d+ - \w+ fine/u, 'passing tests stay out of the failure output');
});
test('a failure report shows the tests, what the file printed, and otherwise the end of the output', () => {
  const block = ['    not ok 2 - inner', '      ---', "      error: 'broken'", '      ...'];
  const tap = ['TAP version 13', '# Subtest: outer', '    ok 1 - fine', ...block, 'not ok 1 - outer', '  ---', '  ...', 'ok 2 - other', '# fail 1'];
  assert.equal(failureReport(tap.join('\n')), [...block, 'not ok 1 - outer', '  ---', '  ...'].join('\n'));
  assert.equal(failureReport('SyntaxError: bad\nexit', 4), 'exit');
  assert.equal(failureReport(tap.join('\n'), 10).length, 10);
  // Node names a file that cannot load, or breaks outside a test, only as "test failed". The cause is in comment lines.
  const file = ['not ok 1 - lost.test.mjs', '  ---', "  error: 'test failed'", '  ...'], cause = '# SyntaxError: no export named gone';
  const counters = ['1..1', '# tests 1', '# pass 0', '# fail 1', '# duration_ms 42.8'];
  assert.equal(failureReport([cause, '# Subtest: lost.test.mjs', ...file, ...counters].join('\n')), [...file, cause].join('\n'));
});
test('a suite that cannot load reports why', async t => {
  localEnvironment(t);
  const f = fixture(t);
  writeFileSync(join(f.root, '__tests__/lost.test.mjs'), "import { gone } from 'node:fs'; import test from 'node:test'; test('never', () => gone);\n");
  assert.equal(await f.invoke(['--concurrency=1']), 1);
  assert.match(f.messages.join('\n'), /does not provide an export named 'gone'/u);
});
test('recorded slow suites start first when nothing has been measured', async t => {
  localEnvironment(t);
  const f = fixture(t), contracts = JSON.parse(readFileSync(join(f.root, 'test/impact-contracts.json')));
  for (const name of ['a', 'z']) writeFileSync(join(f.root, `__tests__/${name}.test.mjs`), "import test from 'node:test'; test('fine', () => {});\n");
  writeFileSync(join(f.root, 'test/impact-contracts.json'), JSON.stringify({ ...contracts, slowSeconds: { 'z.test.mjs': 40 } }));
  assert.equal(await f.invoke(['--concurrency=1']), 0);
  assert.deepEqual(f.messages.filter(line => line.startsWith('running __tests__/')).map(line => basename(line)), ['z.test.mjs', 'a.test.mjs', 'small.test.mjs']);
});
test('a cancelled run starts no further suite and records the interruption', async t => {
  localEnvironment(t);
  const f = fixture(t), started = join(f.root, '.git/suite-started');
  for (const name of ['a', 'b', 'c']) writeFileSync(join(f.root, `__tests__/${name}.test.mjs`),
    "import { writeFileSync } from 'node:fs'; import test from 'node:test'; writeFileSync('.git/suite-started', '');\n"
    + "test('slow', () => new Promise(resolve => setTimeout(resolve, 20_000)));\n");
  const runner = new URL('../bin/agentic-os-tests.mjs', import.meta.url).href;
  const child = spawn(process.execPath, ['--input-type=module', '-e',
    `import { runTests } from ${JSON.stringify(runner)}; process.exitCode = await runTests(['affected', '--base=HEAD', '--concurrency=1'], { root: process.cwd() });`],
  { cwd: f.root, stdio: ['ignore', 'pipe', 'inherit'] });
  let output = ''; child.stdout.on('data', bytes => { output += bytes; });
  const wait = setInterval(() => { if (existsSync(started)) { clearInterval(wait); child.kill('SIGTERM'); } }, 50);
  t.after(() => clearInterval(wait));
  assert.equal(await new Promise(resolve => child.once('close', resolve)), 1);
  assert.equal(output.match(/running __tests__\//gu).length, 1);
  assert.equal(f.receipt().outcome, 'interrupted');
  assert.doesNotMatch(output, /failed checks/u, 'an interrupted suite is not a broken one');
});

test('release check pool fills freed slots, bounds concurrency and preserves stage failure', async () => {
  const started=[], complete=new Map(); let active=0,max=0;
  const checks=Array.from({length:6},(_,i)=>({name:String(i),estimatedMs:6-i}));
  const running=runCheckPool(checks, async check=>{
    started.push(check.name);max=Math.max(max,++active);
    const ok=await new Promise(resolve=>complete.set(check.name,resolve));active--;return ok;
  });
  assert.deepEqual(started,['0','1','2','3']);
  complete.get('1')(true); await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(started,['0','1','2','3','4']);
  complete.get('2')(false); await new Promise(resolve=>setImmediate(resolve));
  for(const id of ['0','3','4'])complete.get(id)(true);
  await running; assert.equal(max,4);assert.equal(active,0);assert(!started.includes('5'));
});
test('pool honors every supported width and rejects invalid widths', async () => {
  const checks = Array.from({ length: 9 }, (_, i) => ({ name: String(i) }));
  for (const width of [1, 2, 3, 4, 5, 6, 7, 8]) {
    let active = 0, maximum = 0; const visited = [];
    await runCheckPool(checks, async check => {
      maximum = Math.max(maximum, ++active); visited.push(check.name);
      await new Promise(resolve => setImmediate(resolve)); active--; return true;
    }, width);
    assert.equal(maximum, width); assert.equal(active, 0); assert.equal(new Set(visited).size, 9);
  }
  for (const width of [0, 9, 1.5, NaN]) await assert.rejects(runCheckPool(checks, () => true, width), /invalid-check-concurrency/);
});
test('release pool waits for active work after a rejection and runs every successful check once',async()=>{
 const checks=Array.from({length:7},(_,i)=>({name:String(i),estimatedMs:i})),visited=[];
 await runCheckPool(checks,async check=>{visited.push(check.name);return true}); assert.equal(new Set(visited).size,7);
 let release,done=false;const gate=new Promise(r=>release=r);
 const result=runCheckPool(checks,async check=>{if(check.name==='6')throw Error('drift');await gate;done=true;return true});
 release();await assert.rejects(result,/drift/);assert.equal(done,true);
});


test('CI executes behavior once, leaves budgets unobserved, and local validation still runs evaluators', async t => {
  const f = fixture(t, { evaluator: 'node -e "process.exit(9)"' });
  mkdirSync(join(f.root, '.github/workflows'), { recursive: true });
  writeFileSync(join(f.root, '.github/workflows/ci.yml'), readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url)));
  f.git('add', '.'); f.git('commit', '-qm', 'required CI contract');
  const revision = f.git('rev-parse', 'HEAD');
  const env = { GITHUB_ACTIONS: 'true', GITHUB_JOB: 'test', GITHUB_SHA: revision, GITHUB_REPOSITORY: 'example/owner',
    GITHUB_WORKFLOW_REF: 'example/owner/.github/workflows/ci.yml@refs/heads/main', GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '1' };
  const previous = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => { for (const [key, value] of Object.entries(previous))
    value === undefined ? delete process.env[key] : process.env[key] = value; });
  assert.equal(await runTests(['affected', '--base=HEAD', '--committed', '--fresh'],
    { root: f.root, ci: true, out: () => {} }), 0);
  const receipt = f.receipt();
  assert.equal(receipt.results.length, 1); assert.equal(receipt.results[0].name, '__tests__/small.test.mjs');
  assert.equal(receipt.results[0].reused, false);
  assert.equal(receipt.externalRequiredChecks[0].status, 'not-observed');
  await assert.rejects(runTests(['affected', '--base=HEAD'], { root: f.root, ci: true }), /ci-options/);
  assert.equal(await f.invoke(['--fresh']), 1, 'local entrypoint must execute the failing evaluator');
  assert.equal(f.receipt().results[0].exitCode, 9);
});

test('declared prerequisites block every execution mode before discovery or child work', async t => {
  localEnvironment(t);
  const f = declaredFixture(t, { blocked: true, evaluator: 'node -e "process.exit(19)"' });
  for (const mode of ['fast', 'git', 'affected', 'all']) {
    const args = mode === 'fast' || mode === 'git' ? [mode] : [mode, '--base=missing-baseline'];
    await assert.rejects(runTests(args, { root: f.root, out: text => f.messages.push(text) }), /blocked-workflow-dependencies/);
  }
  assert.deepEqual(f.messages, []);
  assert.equal(existsSync(join(receiptDirectory(f.root), 'last.json')), false);
  assert.equal(await runTests(['plan', '--base=HEAD'], { root: f.root, out: text => f.messages.push(text) }), 0);
  assert.equal(JSON.parse(f.messages[0]).cost.selected, 1);
});

test('unfinished writer and reviewer handoffs block every runner mode without spawning or replacing receipts', async t => {
  localEnvironment(t);
  const f = declaredFixture(t), repository = 'github.com/example/test-runner';
  const selected = readSelectedWorkflow(f.root, repository), workspace = workflowPaths(f.root, repository).workspace;
  const participants = ['writer', 'reviewer'].map(role => ({ memberId: basename(f.root), traceId: role, role }));
  collectWorkflowValue(f.root, repository, { ...selected.manifest,
    execution: { ...selected.manifest.execution, readiness: { version: 1, participants } },
    members: selected.manifest.members.map(row => ({ ...row, file: resolve(workspace, row.file) })),
    previous: { file: selected.path, digest: selected.digest } });
  for (const mode of ['fast', 'git', 'affected', 'all']) {
    const args = ['fast', 'git'].includes(mode) ? [mode] : [mode, '--base=missing-baseline'];
    await assert.rejects(runTests(args, { root: f.root, out: text => f.messages.push(text) }), error =>
      error.blockers?.filter(row => row.reason === 'participant-handoff-not-current-complete').length === 2);
  }
  assert.deepEqual(f.messages, []);
  assert.equal(existsSync(join(receiptDirectory(f.root), 'last.json')), false);
});

test('eligible declarations run and preserve native local reuse until a prerequisite changes', async t => {
  localEnvironment(t);
  const f = declaredFixture(t);
  assert.equal(await f.invoke(), 0);
  assert.equal(await f.invoke(), 0);
  const completed = f.receipt();
  assert.ok(completed.results.every(row => row.reused));
  f.block();
  await assert.rejects(f.invoke(), /blocked-workflow-dependencies/);
  assert.deepEqual(f.receipt(), completed, 'a blocked retry cannot renew or replace valid check evidence');
});

test('dependency drift after planning blocks bound CI reuse under the receipt lock', async t => {
  localEnvironment(t);
  const f = declaredFixture(t, { evaluator: 'node -e "process.exit(19)"' });
  const source = snapshot({ root: f.root, base: 'HEAD' }).identity;
  const observation = { source: { revision: source.headRevision, tree: source.headTree }, ci: { runId: 42 },
    coverage: { scope: 'required-ci-checks', workflowPath: '.github/workflows/ci.yml', workflowId: 7, attempt: 1,
      checks: ['budgets', 'test'].map(name => ({ name, status: 'completed', conclusion: 'success' })) },
    get status() { f.block(); return 'passed'; } };
  assert.equal(await runTests(['affected', '--base=HEAD', '--ci-run=42'],
    { root: f.root, ciObservation: observation, out: text => f.messages.push(text) }), 1);
  assert.equal(f.receipt().outcome, 'blocked');
  assert.match(f.receipt().error, /blocked-workflow-dependencies/);
  assert.deepEqual(f.receipt().results, []);
  const release = lockReceipts(receiptDirectory(f.root)); release();
});

test('new prerequisites prevent local reuse and child execution at their effect boundaries', async t => {
  localEnvironment(t);
  for (const reuse of [false, true]) await t.test(reuse ? 'reuse' : 'child', async child => {
    const f = declaredFixture(child);
    if (reuse) assert.equal(await f.invoke(), 0);
    let blocked = false;
    const out = line => {
      f.messages.push(line);
      if (!blocked && (reuse ? line.startsWith('cost:') : line === 'running evaluators')) {
        blocked = true; f.block();
      }
    };
    assert.equal(await runTests(['affected', '--base=HEAD'], { root: f.root, out }), 1);
    assert.equal(blocked, true);
    assert.match(f.receipt().error, /blocked-workflow-dependencies/);
    assert.deepEqual(f.receipt().results, []);
    const release = lockReceipts(receiptDirectory(f.root)); release();
  });
});

test('selected workflow cannot disappear during execution or cover a different candidate', async t => {
  localEnvironment(t);
  const f = declaredFixture(t);
  let changed = false;
  assert.equal(await runTests(['affected', '--base=HEAD'], { root: f.root, out: line => {
    if (!changed && line === 'running evaluators') {
      changed = true;
      for (const key of f.git('config', '--name-only', '--get-regexp', '^agentic-os\\.workflow').split('\n'))
        f.git('config', '--local', '--unset-all', key);
    }
  } }), 1);
  assert.equal(f.receipt().error, 'blocked-workflow-effect-identity-drift');
  assert.deepEqual(f.receipt().results, []);
  const g = declaredFixture(t);
  writeFileSync(join(g.root, 'new.md'), '# New candidate'); g.git('add', '.'); g.git('commit', '-qm', 'different source');
  await assert.rejects(g.invoke(), /candidate-revision-drift/);
});

test('legacy selected roots and unrelated declared members preserve standalone execution', async t => {
  localEnvironment(t);
  const f = fixture(t, { workflow: true });
  startWorkflow(f.root, 'github.com/example/test-runner', { revision: f.git('rev-parse', 'HEAD'),
    planningPath: 'native-prd-tad-adr-mvp-gtm.md', worktreeId: basename(f.root) });
  assert.equal(await f.invoke(), 0);
  const unrelated = declaredFixture(t, { blocked: true, memberId: 'another-worktree' });
  assert.equal(await unrelated.invoke(), 0);
});

test('an enrolled run survives an unrelated START and reuses its unchanged inputs', async t => {
  localEnvironment(t);
  const f = declaredFixture(t);
  let switched = false;
  assert.equal(await runTests(['affected', '--base=HEAD'], { root: f.root, out: line => {
    if (!switched && line === 'running evaluators') {
      switched = true;
      startWorkflow(f.root, 'github.com/example/test-runner', { revision: f.git('rev-parse', 'HEAD'),
        planningPath: 'native-prd-tad-adr-mvp-gtm.md', worktreeId: 'unrelated-owner',
        execution: { version: 1, checkoutLimit: 1, dependencies: { version: 1, edges: [] } } });
    }
  } }), 0);
  assert.equal(switched, true);
  assert.equal(f.receipt().outcome, 'passed');
  assert.equal(await f.invoke(), 0);
  assert.ok(f.receipt().results.every(row => row.reused));
  const release = lockReceipts(receiptDirectory(f.root)); release();
});

test('removing shared navigation does not unenroll an indexed lane or erase its prerequisites', async t => {
  localEnvironment(t);
  const f = declaredFixture(t);
  f.git('config', '--local', '--unset', 'agentic-os.workflowManifest');
  assert.equal(await f.invoke(), 0);
  const blocked = declaredFixture(t, { blocked: true });
  blocked.git('config', '--local', '--unset', 'agentic-os.workflowManifest');
  await assert.rejects(blocked.invoke(), /blocked-workflow-dependencies/);
});

test('released allocations do not keep canonical checks enrolled without an exact ref binding', async t => {
  localEnvironment(t);
  const f = fixture(t, { workflow: true }), repository = 'github.com/example/test-runner';
  const worktreeId = basename(f.root), revision = f.git('rev-parse', 'HEAD'), ref = 'agent/device/released';
  startWorkflow(f.root, repository, { revision, planningPath: 'native-prd-tad-adr-mvp-gtm.md', worktreeId,
    execution: { version: 1, checkoutLimit: 1, dependencies: { version: 1, edges: [] } },
    allocation: { worktreeId, ref, path: join(f.root, '..', 'released-lane'), baseRevision: revision,
      headRevision: revision, writeDigest: 'a'.repeat(64), state: 'active', operation: 'create' } });
  assert.equal(releaseWorkflowAllocation(f.root, repository, ref).released, true);
  assert.equal(await f.invoke(), 0);
  assert.equal(f.receipt().outcome, 'passed');
});

test('invalid selected evidence fails closed without enrolling a legacy repository', async t => {
  const f = fixture(t);
  f.git('config', '--local', 'agentic-os.workflowManifest', join(f.root, '.git/missing-manifest.json'));
  await assert.rejects(f.invoke(), /ENOENT/);
  assert.equal(existsSync(join(receiptDirectory(f.root), 'last.json')), false);
  assert.equal(existsSync(join(f.root, '.agentic-os.json')), false);
});

test('legacy fast and git share the receipt lock without fabricating an affected receipt', async t => {
  const f = fixture(t);
  writeFileSync(join(f.root, '__tests__/lane-state.test.mjs'), "import test from 'node:test'; test('fast', () => {});\n");
  for (const mode of ['fast', 'git']) {
    const release = lockReceipts(receiptDirectory(f.root));
    await assert.rejects(runTests([mode], { root: f.root, out: () => {} }), /already-running/); release();
    assert.equal(await runTests([mode], { root: f.root, out: text => f.messages.push(text) }), 0);
  }
  assert.equal(f.messages.filter(text => /# pass 1/u.test(text)).length, 2);
  assert.equal(existsSync(join(receiptDirectory(f.root), 'last.json')), false);
});

test('workflow guard owner bytes participate in every bounded check fingerprint', t => {
  const f = fixture(t), plan = { suites: [{ path: '__tests__/small.test.mjs', stage: 'behavior' }] };
  const check = () => validationChecks(snapshot({ root: f.root, base: 'HEAD' }), plan)[1];
  assert.equal(check().inputs.scope, 'inputs');
  mkdirSync(join(f.root, 'bin'));
  let before = check().fingerprint;
  for (const path of ['.agentic-os.json', 'bin/agentic-os-workflow.mjs',
    'bin/agentic-os-workflow-archive.mjs', 'bin/agentic-os-workflow-observation.mjs']) {
    writeFileSync(join(f.root, path), '// changed owner input\n');
    const after = check().fingerprint;
    assert.notEqual(after, before, path); before = after;
  }
});
