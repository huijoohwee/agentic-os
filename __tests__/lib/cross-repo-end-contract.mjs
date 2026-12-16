import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateEndManifest, runCrossRepoEnd, main } from '../../scripts/agentic-os-cross-repo-end.mjs';

export function registerCrossRepoEndTests(test, assert) {
const head = 'a'.repeat(40), entry = (repository, overrides = {}) => ({
  repository, ref: 'agent/device/lane', expectedHead: head, effects: ['merge', 'sync', 'cleanup'], writersStopped: true, ...overrides,
}), status = (overrides = {}) => ({ schema: 'agentic-os/completion-status/v1', ref: 'agent/device/lane',
  lane: { head, mounted: true, clean: true, dirtyState: 'clean' }, closeout: { adlcState: 'continuable' }, ...overrides });

test('manifest is strict, bounded, one exact lane per repo, and cannot carry authority', () => {
  assert.equal(validateEndManifest({ schema: 'agentic-os/cross-repo-end-manifest/v1', entries: [entry('/repo/a')] }).length, 1);
  const invalid = [{ ...entry('/repo/a'), authorityHead: head }, { ...entry('relative/repo') }, { ...entry('/repo/a'), writersStopped: false }, { ...entry('/repo/a'), expectedHead: undefined }];
  for (const row of invalid) assert.throws(() => validateEndManifest({ schema: 'agentic-os/cross-repo-end-manifest/v1', entries: [row] }));
  for (const manifest of [{ extra: true, entries: [entry('/repo/a')] }, { entries: [null] }, { entries: [entry('/repo/a'), entry('/repo/a')] },
    { entries: Array.from({ length: 33 }, (_, i) => entry(`/repo/${i}`)) }])
    assert.throws(() => validateEndManifest({ schema: 'agentic-os/cross-repo-end-manifest/v1', ...manifest }));
});

test('preflights all rows, preserves dirty lanes, skips completed rows, and resumes only eligible native END', async () => {
  const rows = [entry('/repo/a'), entry('/repo/b'), entry('/repo/c')], calls = [], events = []; let pass = 0;
  const observe = async row => { calls.push(`status:${row.repository}`);
    if (row.repository.endsWith('/a')) return status({ closeout: { adlcState: pass === 0 ? 'continuable' : 'complete' } });
    if (row.repository.endsWith('/b')) return status({ lane: { head, mounted: true, clean: pass > 0, dirtyState: pass > 0 ? 'clean' : 'dirty' } });
    return status({ closeout: { adlcState: 'complete' } }); };
  const apply = async row => { calls.push(`end:${row.repository}`); return row.repository.endsWith('/a') && pass === 0 ? 2 : 0; };
  const first = await runCrossRepoEnd(rows, { observe, apply, validateRepository: () => {}, out: value => events.push(JSON.parse(value)) });
  assert.equal(first.code, 1); assert.deepEqual(calls.slice(0, 3), ['status:/repo/a', 'status:/repo/b', 'status:/repo/c']); assert.deepEqual(calls.slice(3), ['end:/repo/a']);
  assert.equal(first.results[1].reason, 'lane-bytes-preserved'); assert.equal(first.results[2].status, 'complete');
  pass = 1; calls.length = 0;
  const second = await runCrossRepoEnd(rows, { observe, apply, validateRepository: () => {}, out: value => events.push(JSON.parse(value)) });
  assert.equal(second.code, 0); assert.deepEqual(calls.slice(3), ['end:/repo/b']);
  assert.equal(events.every(row => row.authority === false && row.receipt === false), true);
});

test('unobservable or incomplete status blocks that row before native END', async () => {
  const rows = [entry('/repo/unobservable'), entry('/repo/incomplete'), entry('/repo/ready')], applied = [];
  const result = await runCrossRepoEnd(rows, { observe: async row => row.repository.endsWith('/unobservable')
    ? status({ lane: { head, mounted: true, clean: false, dirtyState: 'unobservable-at-missing-path' } })
    : row.repository.endsWith('/incomplete') ? status({ lane: { head } }) : status(),
  apply: async row => { applied.push(row.repository); return 0; }, validateRepository: () => {}, out: () => {} });
  assert.equal(result.code, 1); assert.deepEqual(applied, ['/repo/ready']); assert.equal(result.results[0].reason, 'lane-bytes-unobservable');
  assert.equal(result.results[1].reason, 'native-status-incomplete');
});

test('a stale candidate is blocked before native END and does not stop another repository', async () => {
  const rows = [entry('/repo/stale'), entry('/repo/live')], applied = [];
  const result = await runCrossRepoEnd(rows, { observe: async row => status({
    lane: { head: row.repository.endsWith('stale') ? 'b'.repeat(40) : head, mounted: true, clean: true, dirtyState: 'clean' },
  }), apply: async row => { applied.push(row.repository); return 0; }, validateRepository: () => {}, out: () => {} });
  assert.equal(result.code, 1); assert.deepEqual(applied, ['/repo/live']); assert.equal(result.results[0].reason, 'expected-head-mismatch');
});

test('one bounded pass defers later rows when the shared time budget expires', async () => {
  const rows = [entry('/repo/a'), entry('/repo/b')]; let time = 0; const applied = [];
  const result = await runCrossRepoEnd(rows, { observe: async () => status(), validateRepository: () => {},
    timeoutMs: 10, now: () => time, apply: async row => { applied.push(row.repository); time = 10; return 2; }, out: () => {} });
  assert.equal(result.code, 2); assert.deepEqual(applied, ['/repo/a']); assert.equal(result.results[1].status, 'deferred');
});

test('CLI uses the canonical Agentic OS executable with target cwd and dispatches exact native END effects', async t => {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'agentic-os-cross-repo-end-'))), repository = join(parent, 'repo'), bin = join(repository, 'bin');
  mkdirSync(bin, { recursive: true }); execFileSync('git', ['init', '--quiet', '--initial-branch=main'], { cwd: repository });
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  writeFileSync(join(bin, 'agentic-os.mjs'), "throw new Error('untrusted target CLI must not execute');");
  const trustedBin = join(parent, 'trusted-agentic-os', 'bin'), trustedCli = join(trustedBin, 'agentic-os.mjs');
  mkdirSync(trustedBin, { recursive: true });
  writeFileSync(trustedCli, `
    const args = process.argv.slice(2);
    if (args[0] === 'completion') console.log(JSON.stringify({ schema: 'agentic-os/completion-status/v1', ref: args[2].slice(6),
      lane: { head: '${head}', mounted: true, clean: true, dirtyState: 'clean' }, closeout: { adlcState: 'continuable' } }));
    else console.log(JSON.stringify({ event: 'native-end', args }));
  `);
  const manifestPath = join(parent, 'manifest.json');
  writeFileSync(manifestPath, JSON.stringify({ schema: 'agentic-os/cross-repo-end-manifest/v1', entries: [entry(repository)] }));
  const out = [], errors = [], code = await main([`--manifest=${manifestPath}`, '--timings'], { out: value => out.push(value), err: value => errors.push(value), validateInvocation: () => trustedCli });
  assert.equal(code, 0, errors.join('\n')); assert.deepEqual(errors, []);
  const nativeEnd = out.map(value => { try { return JSON.parse(value); } catch { return null; } }).find(value => value?.event === 'native-end');
  assert.ok(nativeEnd);
  assert.ok(nativeEnd.args.includes(`--ref=agent/device/lane`)); assert.ok(nativeEnd.args.includes(`--expected-head=${head}`));
  assert.ok(nativeEnd.args.includes('--effects=merge,sync,cleanup'));
  assert.equal(nativeEnd.args.some(arg => arg.startsWith('--authority-head=')), false);
  assert.ok(nativeEnd.args.includes('--stopped')); assert.ok(nativeEnd.args.includes('--timings'));
});
}
