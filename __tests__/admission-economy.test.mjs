import { enrollFixtureWorkspace, WORKSPACE_OWNER } from './helpers/material-workspace.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { applyLaneRebind, checkoutCapacity, cmdStart, planLaneRebind } from '../bin/agentic-os-admission.mjs';
import { collectWorkflowValue, readSelectedWorkflow, startWorkflow } from '../bin/agentic-os-workflow.mjs';
import { createRepositoryProfile } from '../src/governance.mjs';
import { ensureRepositoryTrust } from '../src/git-repository.mjs';
import { git, headSha, worktrees } from '../src/git.mjs';
import * as records from '../src/lane-records.mjs';
import { lanePath, runPublishedLaneSuccessor } from '../src/worktree.mjs';
import { hash } from '../bin/agentic-os-test-inputs.mjs';
import { matchesAllocationCheckpointSuccessor, readmissionPredecessors, successorRecordPlan } from '../src/lane-state.mjs';
import { validateCommandArguments } from '../bin/agentic-os-argv.mjs';
const exec = promisify(execFile);
const cli = fileURLToPath(new URL('../bin/agentic-os.mjs', import.meta.url));
function fixture(t) {
  const parent = mkdtempSync(join(tmpdir(), 'admission-economy-')), root = join(parent, 'agentic-os');
  t.after(() => rmSync(parent, { recursive: true, force: true })); mkdirSync(root);
  const run = (...args) => git(args, { cwd: root });
  run('init', '--quiet', '--initial-branch=main'); run('config', 'user.name', 'Test'); run('config', 'user.email', 'test@example.invalid');
  const policy = { protectedBranch: 'main', protectedRef: 'refs/remotes/origin/main' };
  const profile = createRepositoryProfile({ repository: WORKSPACE_OWNER,
    canonical: { localRef: 'refs/heads/main', remoteRef: policy.protectedRef },
    adapters: { repository: { id: 'git', version: '1' }, provider: null } });
  const plan = 'native-prd-tad-adr-mvp-gtm.md';
  enrollFixtureWorkspace(root);
  writeFileSync(join(root, '.gitignore'), '.DS_Store\n');
  writeFileSync(join(root, plan), '# Existing joined plan\n');
  writeFileSync(join(root, '.agentic-os.json'), JSON.stringify(profile));
  writeFileSync(join(root, 'owned.txt'), 'owned\n');
  run('add', '.'); run('-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'base');
  const remote = join(parent, 'remote.git'); run('init', '--quiet', '--bare', remote);
  run('remote', 'add', 'origin', remote); run('push', '--quiet', '-u', 'origin', 'main');
  ensureRepositoryTrust(root, profile, { allowCreate: true });
  const events = [], effects = [], fetches = [];
  const services = { out: line => events.push(line), err: line => events.push(line),
    projectCache: (record, cwd) => records.put(record, cwd), effectReceipt: (operation, receipt) => {
      if (operation === 'fetch') { fetches.push(receipt); events.push('fetch'); }
      else effects.push(operation);
      return receipt;
    }, remoteName: () => 'origin', requireCanonical: () => {
      events.push('canonical');
      assert.equal(run('branch', '--show-current'), 'main');
    } };
  const start = (scope, ...flags) => cmdStart(root, [scope, '--device=test-device', '--write=owned.txt', ...flags], policy, profile, services);
  const selected = () => readSelectedWorkflow(root, profile.repository, { required: true });
  return { root, parent, run, plan, profile, policy, events, effects, fetches, start, selected, services };
}
test('zero declared allowance still refreshes the protected ref before refusing checkout', async t => {
  const f = fixture(t);
  await assert.rejects(f.start('one', `--plan=${f.plan}`, '--checkout-limit=0'), /allows no checkout/);
  assert.equal(f.fetches.length, 1); assert.deepEqual(f.effects, []); assert.equal(worktrees(f.root).length, 1);
  assert.equal(f.run('status', '--porcelain'), '');
});
test('START refreshes the protected branch before canonical checks and mission planning', async t => {
  const f = fixture(t), initialHead = headSha(f.policy.protectedRef, f.root);
  const updater = join(f.parent, 'updater');
  await exec('git', ['clone', '--quiet', '--branch', 'main', join(f.parent, 'remote.git'), updater]);
  await exec('git', ['-C', updater, 'config', 'user.name', 'Test']);
  await exec('git', ['-C', updater, 'config', 'user.email', 'test@example.invalid']);
  writeFileSync(join(updater, 'upstream.txt'), 'new protected revision\n');
  await exec('git', ['-C', updater, 'add', 'upstream.txt']);
  await exec('git', ['-C', updater, '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'advance protected branch']);
  const expectedHead = (await exec('git', ['-C', updater, 'rev-parse', 'HEAD'])).stdout.trim();
  await exec('git', ['-C', updater, 'push', '--quiet', 'origin', 'HEAD:refs/heads/main']);
  assert.notEqual(initialHead, expectedHead);
  assert.equal(headSha(f.policy.protectedRef, f.root), initialHead);
  assert.equal(await f.start('fresh', `--plan=${f.plan}`, '--checkout-limit=1'), 0);
  assert.equal(headSha(f.policy.protectedRef, f.root), expectedHead);
  assert.equal(f.events.indexOf('fetch') < f.events.indexOf('canonical'), true);
  assert.equal(f.fetches.length, 1);
  assert.equal(f.selected().manifest.allocations[0].baseRevision, expectedHead);
});


test('new planned missions default to one without inheriting unrelated mission navigation', async t => {
  const f = fixture(t), draft = '.workspace/.artifacts/plans/prd-tad-adr-mvp-gtm.md', draftFile = join(f.parent, draft), bytes = version => `---\ndoc_type: PRD-TAD-ADR-MVP-GTM\n---\n# Draft ${version}\n`;
  mkdirSync(join(f.parent, '.workspace', '.artifacts', 'plans'), { recursive: true }); writeFileSync(draftFile, bytes('0.3.1'));
  assert.equal(await f.start('one', `--plan=${draft}`), 0);
  const first = f.selected(), previousBytes = readFileSync(first.path, 'utf8'), effects = f.effects.length; assert.equal(first.manifest.execution.checkoutLimit, 1);
  writeFileSync(draftFile, bytes('0.3.2'));
  assert.equal(await f.start('one', `--plan=${draft}`), 0);
  const current = f.selected();
  assert.notEqual(current.manifest.id, first.manifest.id); assert.equal(current.manifest.planning.digest, hash(bytes('0.3.2')));
  assert.equal(readFileSync(first.path, 'utf8'), previousBytes); assert.equal(current.manifest.planning.source, 'working-tree'); assert.equal(f.effects.length, effects); assert.equal(worktrees(f.root).length, 2);
  assert.equal(await cmdStart(f.root, ['two', '--device=test-device', '--write=second.txt',
    `--plan=${f.plan}`], f.policy, f.profile, f.services), 0);
  const second = f.selected();
  assert.notEqual(first.manifest.id, second.manifest.id);
  assert.equal(second.manifest.execution.checkoutLimit, 1);
  await assert.rejects(f.start('three'), /overlaps agent\/test-device\/one/); // Unrelated navigation is ignored; actual write conflicts still block.
});

test('CLI and native START reject declarations above five without effects', async t => {
  const f = fixture(t);
  for (const limit of ['6', '32', '-1', '1.5', '05']) {
    assert.match(validateCommandArguments('start', ['one', `--checkout-limit=${limit}`]), /checkout-limit/);
    await assert.rejects(f.start('one', `--plan=${f.plan}`, `--checkout-limit=${limit}`), /checkout-limit/);
  }
  assert.equal(validateCommandArguments('start', ['one', '--checkout-limit=5']), null);
  assert.deepEqual(f.effects, []); assert.equal(worktrees(f.root).length, 1);
});

test('five separate missions share one repository ceiling; existing lanes remain reusable', async t => {
  const f = fixture(t);
  for (let index = 0; index < 5; index++) {
    assert.equal(await cmdStart(f.root, [`task-${index}`, '--device=test-device', `--write=owned-${index}.txt`,
      `--plan=${f.plan}`, '--checkout-limit=5'], f.policy, f.profile, f.services), 0);
  }
  const before = f.effects.length, selected = f.selected();
  await assert.rejects(cmdStart(f.root, ['sixth', '--device=test-device', '--write=sixth.txt',
    `--plan=${f.plan}`, '--checkout-limit=5'], f.policy, f.profile, f.services), { reason: 'blocked-repository-checkout-capacity' });
  assert.equal(await cmdStart(f.root, ['task-4', '--device=test-device', '--write=owned-4.txt',
    `--mission=${selected.path}`], f.policy, f.profile, f.services), 0);
  assert.equal(f.effects.length, before); assert.equal(worktrees(f.root).length, 6);
});

test('same mission reuses dirty owned work and refuses another checkout at capacity', async t => {
  const f = fixture(t);
  assert.equal(await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1'), 0);
  const first = f.selected(), firstBytes = readFileSync(first.path, 'utf8');
  const target = lanePath('one', 'test-device', f.root);
  writeFileSync(join(target, 'owned.txt'), 'unfinished owner bytes\n');
  const previousEffects = f.effects.length;
  assert.equal(await f.start('one', `--mission=${first.path}`), 0);
  assert.equal(f.effects.length, previousEffects);
  assert.equal(readFileSync(join(target, 'owned.txt'), 'utf8'), 'unfinished owner bytes\n');
  assert.equal(f.selected().digest, first.digest);
  await assert.rejects(f.start('two', `--mission=${first.path}`), error => {
    assert.equal(error.reason, 'blocked-admission-capacity');
    assert.match(error.message, /distinct scope and --plan=<PRD-path>/);
    assert.match(error.message, /protected PRD or untracked Markdown draft/);
    assert.match(error.message, /workflow's limit cannot be raised/);
    return true;
  });
  await assert.rejects(f.start('two', `--mission=${first.path}`, '--checkout-limit=2'), /cannot reset or enlarge/);
  assert.equal(f.effects.length, previousEffects); assert.equal(worktrees(f.root).length, 2);
  assert.equal(readFileSync(first.path, 'utf8'), firstBytes);
});

test('a new declared task does not inherit the removed prior task navigation cap', async t => {
  const f = fixture(t);
  await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const prior = f.selected(), priorBytes = readFileSync(prior.path, 'utf8');
  const target = lanePath('one', 'test-device', f.root);
  f.run('worktree', 'remove', target); records.remove('agent/test-device/one', f.root);
  assert.equal(await f.start('two', `--plan=${f.plan}`, '--checkout-limit=1'), 0);
  const next = f.selected();
  assert.notEqual(next.manifest.id, prior.manifest.id);
  assert.equal(next.manifest.execution.checkoutLimit, 1);
  assert.equal(next.manifest.allocations.length, 1);
  assert.equal(next.manifest.allocations[0].worktreeId, 'test-device--two');
  assert.equal(readFileSync(prior.path, 'utf8'), priorBytes);
  const retained = readSelectedWorkflow(f.root, f.profile.repository, { worktreeId: 'test-device--one' });
  assert.equal(retained.digest, prior.digest);
  const effects = f.effects.length;
  await assert.rejects(f.start('three', `--mission=${prior.path}`), /allowance(?: is)? exhausted/);
  await assert.rejects(f.start('one', `--plan=${f.plan}`, '--checkout-limit=1'), /retained allocation/);
  assert.equal(f.effects.length, effects);
});

test('new declaration preserves active peers, validates its own plan and retains exact resume caps', async t => {
  const f = fixture(t);
  await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const prior = f.selected(), target = lanePath('one', 'test-device', f.root), effects = f.effects.length;
  writeFileSync(join(target, 'owned.txt'), 'unfinished peer work\n');
  await assert.rejects(f.start('one', `--plan=${f.plan}`, '--checkout-limit=2'), /cannot reset or enlarge/);
  await assert.rejects(f.start('two', '--plan=missing-prd-tad-adr-mvp-gtm.md', '--checkout-limit=1'), /planning/);
  await assert.rejects(f.start('two', `--plan=${f.plan}`), /overlap|reserved|collision/i);
  await assert.rejects(f.start('two', `--plan=${f.plan}`, '--checkout-limit=1'), /overlap|reserved|collision/i);
  assert.equal(f.effects.filter(effect => effect === 'provision-worktree').length, 1);
  const nextArgs = ['two', '--device=test-device', '--write=second.txt', `--plan=${f.plan}`, '--checkout-limit=1'];
  assert.equal(await cmdStart(f.root, nextArgs, f.policy, f.profile, f.services), 0);
  assert.notEqual(f.selected().manifest.id, prior.manifest.id);
  assert.equal(readFileSync(join(target, 'owned.txt'), 'utf8'), 'unfinished peer work\n');
  assert.equal(readSelectedWorkflow(f.root, f.profile.repository, { worktreeId: basename(target) }).digest, prior.digest);
  assert.equal(worktrees(f.root).length, 3);
  assert.ok(f.effects.length > effects);
});

test('explicit active re-admission extends scope without publishing or replacing dirty bytes', async t => {
  const f = fixture(t);
  await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const before = f.selected(), target = lanePath('one', 'test-device', f.root), head = headSha('HEAD', target);
  const ref = 'agent/test-device/one', prior = records.get(ref, f.root);
  writeFileSync(join(target, 'owned.txt'), 'retained draft\n');
  await assert.rejects(cmdStart(f.root, ['one', '--device=test-device', '--write=additional.txt', `--mission=${before.path}`], f.policy, f.profile, f.services), /Use explicit active readmit/);
  assert.equal(await cmdStart(f.root, ['one', '--device=test-device', '--write=additional.txt', `--mission=${before.path}`, '--readmit', `--expected-head=${head}`], f.policy, f.profile, f.services), 0);
  assert.deepEqual(records.get(ref, f.root).writePaths, ['additional.txt', 'owned.txt']);
  assert.equal(readFileSync(join(target, 'owned.txt'), 'utf8'), 'retained draft\n');
  assert.equal(worktrees(f.root).length, 2);
  assert.equal(f.run('ls-remote', '--refs', 'origin', `refs/heads/${ref}`), '');
  const after = f.selected(); assert.notEqual(after.digest, before.digest);
  assert.equal(after.manifest.allocations[0].state, 'active');
  assert.equal(after.manifest.allocations[0].operation, 'readmit');
  assert.equal(after.manifest.allocations[0].writeDigest, hash(JSON.stringify(['additional.txt', 'owned.txt'])));
  assert.deepEqual(prior.writePaths, ['owned.txt']);
  await assert.rejects(f.start('one', `--mission=${before.path}`), /stale|drift|selected/i);
});

test('another mission START does not displace exact active readmission or its checkout cap', async t => {
  const f = fixture(t);
  await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const original = f.selected(), target = lanePath('one', 'test-device', f.root), head = headSha('HEAD', target);
  const other = startWorkflow(f.root, f.profile.repository, { revision: head, planningPath: f.plan,
    worktreeId: 'test-device--other', execution: { version: 1, checkoutLimit: 1, dependencies: { version: 1, edges: [] } } });
  assert.equal(await cmdStart(f.root, ['one', '--device=test-device', '--write=additional.txt',
    `--mission=${original.path}`, '--readmit', `--expected-head=${head}`], f.policy, f.profile, f.services), 0);
  assert.deepEqual(records.get('agent/test-device/one', f.root).writePaths, ['additional.txt', 'owned.txt']);
  assert.equal(readSelectedWorkflow(f.root, f.profile.repository, { worktreeId: 'test-device--other' }).path, other.manifest);
  const own = readSelectedWorkflow(f.root, f.profile.repository, { worktreeId: basename(target) });
  await assert.rejects(f.start('two', `--mission=${own.path}`), /allowance(?: is)? exhausted/);
  await assert.rejects(f.start('one', `--mission=${original.path}`), /selection-stale/);
  assert.equal(worktrees(f.root).length, 2);
});

for (const transient of [false, true]) test(`active readmission separates protected history from authored bytes: transient=${transient}`, async t => {
  const f = fixture(t);
  await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const target = lanePath('one', 'test-device', f.root), ref = 'agent/test-device/one';
  writeFileSync(join(f.root, 'protected.txt'), 'protected content\n');
  f.run('add', 'protected.txt'); f.run('-c', 'commit.gpgsign=false', 'commit', '-m', 'protected advancement');
  f.run('push', '--quiet', 'origin', 'main');
  git(['merge', '--ff-only', 'refs/remotes/origin/main'], { cwd: target });
  if (transient) for (const content of ['unreserved edit\n', 'protected content\n']) {
    writeFileSync(join(target, 'protected.txt'), content);
    git(['add', 'protected.txt'], { cwd: target });
    git(['-c', 'commit.gpgsign=false', 'commit', '-m', 'transient unreserved edit'], { cwd: target });
  }
  writeFileSync(join(target, 'owned.txt'), 'preserved draft\n');
  const head = headSha('HEAD', target), selected = f.selected(), before = records.get(ref, f.root);
  const invoke = () => cmdStart(f.root, ['one', '--device=test-device', '--write=additional.txt',
    `--mission=${selected.path}`, '--readmit', `--expected-head=${head}`], f.policy, f.profile, f.services);
  if (transient) {
    await assert.rejects(invoke(), /authored bytes outside the current reservation/);
    assert.deepEqual(records.get(ref, f.root), before);
    assert.equal(f.selected().digest, selected.digest);
  } else {
    assert.equal(await invoke(), 0);
    assert.deepEqual(records.get(ref, f.root).writePaths, ['additional.txt', 'owned.txt']);
  }
  assert.equal(headSha('HEAD', target), head);
  assert.equal(readFileSync(join(target, 'owned.txt'), 'utf8'), 'preserved draft\n');
  assert.equal(readFileSync(join(target, 'protected.txt'), 'utf8'), 'protected content\n');
  assert.equal(f.run('ls-remote', '--refs', 'origin', `refs/heads/${ref}`), '');
});

test('retained pending allocation blocks replay and consumes the final slot', async t => {
  const f = fixture(t), revision = headSha('HEAD', f.root), worktreeId = 'test-device--one';
  startWorkflow(f.root, f.profile.repository, { revision, planningPath: f.plan, worktreeId,
    execution: { version: 1, checkoutLimit: 1, dependencies: { version: 1, edges: [] } } });
  const selected = f.selected();
  collectWorkflowValue(f.root, f.profile.repository, { ...selected.manifest,
    members: selected.members.map(row => ({ ...row.ref, file: row.path })),
    previous: { file: selected.path, digest: selected.digest },
    allocations: [{ worktreeId, ref: 'agent/test-device/one', path: lanePath('one', 'test-device', f.root),
      baseRevision: revision, headRevision: revision, writeDigest: hash(JSON.stringify(['owned.txt'])), state: 'pending', operation: 'create' }] }, resolve(f.root, 'workflow-input.json'));
  const pending = f.selected();
  await assert.rejects(f.start('one', `--mission=${pending.path}`), /retained allocation/);
  await assert.rejects(f.start('one', `--plan=${f.plan}`, '--checkout-limit=1'), /retained allocation/);
  await assert.rejects(f.start('two', `--mission=${pending.path}`), /allowance(?: is)? exhausted/);
  assert.deepEqual(f.effects, []); assert.equal(worktrees(f.root).length, 1);
  assert.equal(f.selected().digest, pending.digest);
});

test('two real START contenders cannot both consume one declared slot', async t => {
  const f = fixture(t), revision = headSha('HEAD', f.root);
  startWorkflow(f.root, f.profile.repository, { revision, planningPath: f.plan, worktreeId: 'test-device--one',
    execution: { version: 1, checkoutLimit: 1, dependencies: { version: 1, edges: [] } } });
  const selected = f.selected();
  const invoke = scope => exec(process.execPath, [cli, 'start', scope, '--device=test-device', '--write=owned.txt', `--mission=${selected.path}`], { cwd: f.root }).then(() => ({ code: 0 }), error => ({ code: error.code, stderr: error.stderr }));
  const result = await Promise.all([invoke('one'), invoke('two')]);
  assert.equal(result.filter(item => item.code === 0).length, 1, JSON.stringify(result));
  assert.equal(worktrees(f.root).length, 2); assert.equal(f.selected().manifest.allocations.length, 1);
});

test('exact missing cache recovery adds no authority and changed expected heads still refuse', async t => {
  const f = fixture(t); await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const selected = f.selected(), beforeEffects = f.effects.length;
  await assert.rejects(f.start('one', `--mission=${selected.path}`, `--expected-head=${'0'.repeat(40)}`), /expected head/);
  records.remove('agent/test-device/one', f.root);
  assert.equal(await f.start('one', `--mission=${selected.path}`), 0); assert.equal(records.get('agent/test-device/one', f.root).pr, null);
  assert.equal(worktrees(f.root).length, 2); assert.equal(f.effects.length, beforeEffects);
});

function changeRoot(f, changes) {
  const prior = f.selected();
  collectWorkflowValue(f.root, f.profile.repository, { ...prior.manifest, ...changes,
    members: prior.members.map(row => ({ ...row.ref, file: row.path })),
    previous: { file: prior.path, digest: prior.digest } }, resolve(f.root, 'workflow-input.json'));
  return f.selected();
}
test('invalid planning fails before any fetch, and legacy standalone leaves an unrelated root intact', async t => {
  const f = fixture(t);
  await assert.rejects(f.start('one', '--plan=missing-prd-tad-adr-mvp-gtm.md', '--checkout-limit=1'), /planning/);
  assert.deepEqual(f.effects, []);
  startWorkflow(f.root, f.profile.repository, { revision: headSha('HEAD', f.root), planningPath: f.plan, worktreeId: 'prior-task' });
  const prior = f.selected();
  assert.equal(await f.start('one'), 0);
  assert.equal(f.selected().digest, prior.digest);
  assert.equal(worktrees(f.root).length, 2);
});
test('legacy adoption counts mounted member lanes and zero allows exact reuse only', async t => {
  const f = fixture(t); await f.start('one');
  const target = lanePath('one', 'test-device', f.root), revision = headSha('HEAD', target);
  startWorkflow(f.root, f.profile.repository, { revision, planningPath: f.plan, worktreeId: basename(target) });
  const legacy = f.selected(), effects = f.effects.length;
  await assert.rejects(f.start('two', `--mission=${legacy.path}`, '--checkout-limit=1'), /allowance(?: is)? exhausted/);
  assert.equal(f.effects.length, effects);
  assert.equal(await f.start('one', `--mission=${legacy.path}`, '--checkout-limit=0', `--expected-head=${revision}`), 0);
  const adopted = f.selected();
  await assert.rejects(f.start('two', `--mission=${adopted.path}`), /allows no checkout/);
  assert.equal(worktrees(f.root).length, 2);
});
test('private committed revision refresh is explicit and readmit adopts only declared unreserved bytes', async t => {
  const f = fixture(t); await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const target = lanePath('one', 'test-device', f.root), before = f.selected();
  writeFileSync(join(target, 'owned.txt'), 'committed edit\n');
  git(['add', 'owned.txt'], { cwd: target }); git(['-c', 'commit.gpgsign=false', 'commit', '-m', 'owned'], { cwd: target });
  let head = headSha('HEAD', target);
  await assert.rejects(f.start('one', `--mission=${before.path}`), /candidate-revision-drift/);
  assert.equal(await f.start('one', `--mission=${before.path}`, `--expected-head=${head}`), 0);
  const after = f.selected(); assert.notEqual(after.digest, before.digest);
  assert.equal(after.manifest.allocations[0].headRevision, head);
  writeFileSync(join(target, 'unreserved.txt'), 'retain\n');
  git(['add', 'unreserved.txt'], { cwd: target }); git(['-c', 'commit.gpgsign=false', 'commit', '-m', 'outside'], { cwd: target });
  head = headSha('HEAD', target);
  await assert.rejects(f.start('one', `--mission=${after.path}`, `--expected-head=${head}`, '--readmit'), /outside the current reservation/);
  assert.equal(readFileSync(join(target, 'unreserved.txt'), 'utf8'), 'retain\n');
  assert.equal(await cmdStart(f.root, ['one', '--device=test-device', '--write=unreserved.txt',
    `--mission=${after.path}`, '--readmit', `--expected-head=${head}`], f.policy, f.profile, f.services), 0);
  assert.deepEqual(records.get('agent/test-device/one', f.root).writePaths, ['owned.txt', 'unreserved.txt']);
  assert.equal(readFileSync(join(target, 'unreserved.txt'), 'utf8'), 'retain\n');
  assert.equal(headSha('HEAD', target), head);
});

test('explicit recertification retains an unpublished lane after its reservation outgrows the active allocation', async t => {
  const f = fixture(t); await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const ref = 'agent/test-device/one', target = lanePath('one', 'test-device', f.root);
  const before = f.selected(), prior = records.get(ref, f.root), old = before.manifest.allocations[0];
  writeFileSync(join(target, 'additional.txt'), 'retained owner bytes\n');
  git(['add', 'additional.txt'], { cwd: target }); git(['-c', 'commit.gpgsign=false', 'commit', '-m', 'retained owner bytes'], { cwd: target });
  const head = headSha('HEAD', target), writePaths = ['additional.txt', 'owned.txt'];
  records.putExact({ ...prior, head, writePaths }, prior, f.root);
  const args = ['one', '--device=test-device', `--write=${writePaths.join(',')}`, `--mission=${before.path}`,
    '--readmit', `--expected-head=${head}`];
  assert.equal(await cmdStart(f.root, args, f.policy, f.profile, f.services), 0);
  const after = f.selected(), allocation = after.manifest.allocations[0];
  assert.deepEqual(records.get(ref, f.root).writePaths, writePaths);
  assert.equal(records.get(ref, f.root).head, head);
  assert.equal(allocation.headRevision, head); assert.equal(allocation.writeDigest, hash(JSON.stringify(writePaths)));
  assert.equal(allocation.state, 'active'); assert.equal(allocation.previousWriteDigest, undefined);
  assert.equal(f.run('rev-parse', ref), head); assert.equal(headSha('HEAD', target), head);
  assert.equal(readFileSync(join(target, 'additional.txt'), 'utf8'), 'retained owner bytes\n');
  assert.equal(f.run('ls-remote', '--refs', 'origin', `refs/heads/${ref}`), '');
  assert.match(f.events.at(-1), /"recertified"/);
});

for (const publishedCache of [false, true]) test(`interrupted readmission recovers exact scope ${publishedCache ? 'after' : 'before'} cache CAS`, async t => {
  const f = fixture(t); await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const ref = 'agent/test-device/one', record = records.get(ref, f.root), before = f.selected();
  const old = before.manifest.allocations[0], writePaths = ['additional.txt', 'owned.txt'];
  const pending = { ...old, operation: 'readmit', state: 'pending', previousWriteDigest: old.writeDigest,
    writeDigest: hash(JSON.stringify(writePaths)) };
  const selected = changeRoot(f, { allocations: [pending] });
  if (publishedCache) records.putExact({ ...record, writePaths }, record, f.root);
  const effects = f.effects.length;
  await assert.rejects(cmdStart(f.root, ['one', '--device=test-device', '--write=different.txt', `--mission=${selected.path}`, '--readmit', `--expected-head=${old.headRevision}`], f.policy, f.profile, f.services), /exact pending/);
  assert.equal(await cmdStart(f.root, ['one', '--device=test-device', '--write=additional.txt', `--mission=${selected.path}`, '--readmit', `--expected-head=${old.headRevision}`], f.policy, f.profile, f.services), 0);
  assert.deepEqual(records.get(ref, f.root).writePaths, writePaths);
  assert.equal(f.selected().manifest.allocations[0].state, 'active');
  assert.equal(f.effects.length, effects); assert.equal(worktrees(f.root).length, 2);
});
for (const publishedCache of [false, true]) test(`pending readmit recovers an exact descendant head ${publishedCache ? 'after' : 'before'} cache CAS`, async t => {
  const f = fixture(t); await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const ref = 'agent/test-device/one', target = lanePath('one', 'test-device', f.root);
  const before = f.selected(), prior = records.get(ref, f.root), old = before.manifest.allocations[0];
  const writePaths = ['additional.txt', 'owned.txt'];
  const pending = changeRoot(f, { allocations: [{ ...old, operation: 'readmit', state: 'pending',
    previousWriteDigest: old.writeDigest, writeDigest: hash(JSON.stringify(writePaths)) }] });
  writeFileSync(join(target, 'additional.txt'), 'candidate preserved after interrupted readmit\n');
  git(['add', 'additional.txt'], { cwd: target });
  git(['-c', 'commit.gpgsign=false', 'commit', '-m', 'candidate after interrupted readmit'], { cwd: target });
  const head = headSha('HEAD', target), args = paths => ['one', '--device=test-device', `--write=${paths}`,
    `--mission=${pending.path}`, '--readmit', `--expected-head=${head}`];
  if (publishedCache) records.putExact({ ...prior, head, writePaths }, prior, f.root);
  await assert.rejects(cmdStart(f.root, args('different.txt'), f.policy, f.profile, f.services), /outside the current reservation|exact retained-head reconciliation/);
  assert.equal(f.selected().digest, pending.digest);
  assert.equal(await cmdStart(f.root, args('additional.txt'), f.policy, f.profile, f.services), 0);
  const after = f.selected(), allocation = after.manifest.allocations[0];
  assert.equal(allocation.state, 'active'); assert.equal(allocation.headRevision, head);
  assert.equal(allocation.recoveredFromHead, old.headRevision);
  assert.equal(allocation.previousWriteDigest, undefined);
  assert.equal(after.members[0].child.source.revision, head);
  assert.deepEqual(records.get(ref, f.root).writePaths, writePaths);
  assert.equal(records.get(ref, f.root).head, head);
  assert.equal(f.run('ls-remote', '--refs', 'origin', `refs/heads/${ref}`), '');
  assert.equal(headSha('HEAD', target), head);
  assert.equal(readFileSync(join(target, 'additional.txt'), 'utf8'), 'candidate preserved after interrupted readmit\n');
  assert.deepEqual(prior.writePaths, ['owned.txt']);
});
for (const publishedCache of [false, true]) test(`interrupted expanded successor readmit recovers ${publishedCache ? 'after' : 'before'} cache CAS`, async t => {
  const f = fixture(t); await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const predecessorRef = 'agent/test-device/one', ref = 'agent/test-device/next';
  const target = lanePath('one', 'test-device', f.root), head = headSha('HEAD', target);
  f.run('push', 'origin', `refs/heads/${predecessorRef}:refs/heads/${predecessorRef}`);
  const predecessor = records.get(predecessorRef, f.root);
  records.putExact({ ...predecessor, state: 'published', head }, predecessor, f.root);
  runPublishedLaneSuccessor({ cwd: target, predecessorRef, scope: 'next', explicitHead: head,
    remote: 'origin', protectedRef: f.policy.protectedRef, out: () => {}, expandedWritePaths: ['build.txt'] });
  const record = records.get(ref, f.root), old = f.selected().manifest.allocations[0];
  const writePaths = ['build.txt', 'dependency.txt', 'owned.txt'];
  const pending = { ...old, ref, predecessorRef, state: 'pending', operation: 'readmit',
    previousWriteDigest: old.writeDigest, writeDigest: hash(JSON.stringify(writePaths)) };
  const selected = changeRoot(f, { allocations: [pending] });
  if (publishedCache) records.putExact({ ...record, writePaths }, record, f.root);
  const resume = (paths = 'dependency.txt', expected = head) => cmdStart(f.root, ['next', '--device=test-device',
    `--write=${paths}`, `--mission=${selected.path}`, '--readmit', `--expected-head=${expected}`], f.policy, f.profile, f.services);
  const effects = f.effects.length, stable = records.get(ref, f.root);
  await assert.rejects(resume('outside.txt'), /scope evidence|exact pending/);
  await assert.rejects(resume('dependency.txt', 'f'.repeat(40)), /expected head/);
  records.putExact({ ...stable, writePaths: [...stable.writePaths, 'outside.txt'] }, stable, f.root);
  await assert.rejects(resume(), /scope evidence|exact pending/);
  records.putExact(stable, records.get(ref, f.root), f.root);
  if (!publishedCache) {
    const prior = records.get(predecessorRef, f.root);
    records.putExact({ ...prior, writePaths: ['different.txt'] }, prior, f.root);
    await assert.rejects(resume(), /scope evidence/);
    records.putExact(prior, records.get(predecessorRef, f.root), f.root);
  }
  assert.equal(f.selected().digest, selected.digest);
  assert.equal(await resume(), 0);
  assert.deepEqual(records.get(ref, f.root).writePaths, writePaths);
  assert.equal(f.selected().manifest.allocations[0].state, 'active');
  assert.equal(f.selected().manifest.allocations[0].previousWriteDigest, undefined);
  assert.equal(f.effects.length, effects); assert.equal(worktrees(f.root).length, 2);
});
for (const hops of [1, 2, 3]) test(`${hops} published successors reuse the retained checkout and mission slot`, async t => {
  const f = fixture(t); await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const target = lanePath('one', 'test-device', f.root), ref = 'agent/test-device/one', head = headSha('HEAD', target);
  let predecessor = ref;
  for (let index = 1; index <= hops; index++) {
    f.run('push', 'origin', `refs/heads/${predecessor}:refs/heads/${predecessor}`);
    const prior = records.get(predecessor, f.root);
    records.putExact({ ...prior, state: 'published', head,
      handoff: { schema: 'agentic-os-provider-handoff/v1', provider: 'github-gh' } }, prior, f.root);
    assert.equal(runPublishedLaneSuccessor({ cwd: target, predecessorRef: predecessor, scope: `next-${index}`, explicitHead: head,
      remote: 'origin', protectedRef: f.policy.protectedRef, out: () => {}, expandedWritePaths: ['additional.txt'] }), 0);
    predecessor = `agent/test-device/next-${index}`;
  }
  const before = f.selected();
  assert.equal(await cmdStart(f.root, [`next-${hops}`, '--device=test-device', '--write=additional.txt', `--mission=${before.path}`, '--readmit', `--expected-head=${head}`], f.policy, f.profile, f.services), 0);
  const after = f.selected();
  assert.equal(worktrees(f.root).length, 2); assert.equal(after.manifest.allocations.length, 1);
  assert.equal(after.manifest.allocations[0].path, target);
  assert.equal(after.manifest.allocations[0].ref, predecessor);
  assert.equal(after.manifest.allocations[0].predecessorRef, ref);
  await assert.rejects(f.start('two', `--mission=${after.path}`), /allowance(?: is)? exhausted/);
});

test('reconciled successor readmit checks prerequisites before atomically advancing its member', async t => {
  const f = fixture(t); await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const target = lanePath('one', 'test-device', f.root), predecessorRef = 'agent/test-device/one';
  let selected = f.selected(), head = headSha('HEAD', target);
  assert.equal(await cmdStart(f.root, ['one', '--device=test-device', '--write=additional.txt',
    `--mission=${selected.path}`, '--readmit', `--expected-head=${head}`], f.policy, f.profile, f.services), 0);
  selected = f.selected();
  const previousAllocation = selected.manifest.allocations[0], writePaths = records.get(predecessorRef, f.root).writePaths;
  const reconciliation = { schema: 'agentic-os/workflow-published-head-reconciliation/v1',
    base: f.policy.protectedRef, baseSha: previousAllocation.baseRevision, planDigest: 'a'.repeat(64), pr: 1,
    preservedRef: `refs/agentic-os/recovery/published-head/${'b'.repeat(24)}`,
    priorAllocationHead: head, priorMemberRevision: head, priorWriteDigest: previousAllocation.writeDigest,
    selectedPaths: writePaths, targetHead: head, writeDigest: hash(JSON.stringify(writePaths)) };
  f.run('update-ref', reconciliation.preservedRef, head);
  selected = changeRoot(f, { allocations: [{ ...previousAllocation, headReconciliation: reconciliation }] });
  const predecessor = records.get(predecessorRef, f.root);
  f.run('push', '--quiet', 'origin', `refs/heads/${predecessorRef}:refs/heads/${predecessorRef}`);
  records.putExact({ ...predecessor, state: 'published', head,
    handoff: { schema: 'agentic-os-provider-handoff/v1', provider: 'github-gh' } }, predecessor, f.root);
  writeFileSync(join(target, 'owned.txt'), 'successor candidate\n');
  assert.equal(runPublishedLaneSuccessor({ cwd: target, predecessorRef, scope: 'next', explicitHead: head,
    remote: 'origin', protectedRef: f.policy.protectedRef, out: () => {}, message: 'commit successor candidate' }), 0);
  const nextRef = 'agent/test-device/next', nextHead = headSha('HEAD', target);
  assert.equal(records.get(nextRef, f.root).head, nextHead);
  assert.equal(await cmdStart(f.root, ['next', '--device=test-device', '--write=additional.txt',
    `--mission=${selected.path}`, '--readmit', `--expected-head=${nextHead}`], f.policy, f.profile, f.services), 0);
  selected = f.selected();
  assert.equal(selected.manifest.allocations[0].ref, nextRef);
  assert.equal(selected.manifest.allocations[0].predecessorRef, predecessorRef);
  assert.equal(selected.manifest.allocations[0].headRevision, nextHead);
  assert.deepEqual(selected.manifest.allocations[0].headReconciliation, reconciliation);
  assert.equal(selected.members[0].child.source.revision, nextHead);
});

test('multi-hop readmission refuses a missing older remote without changing the mission or reservation', async t => {
  const f = fixture(t); await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1');
  const target = lanePath('one', 'test-device', f.root), cachedHead = headSha('HEAD', target);
  writeFileSync(join(target, 'owned.txt'), 'advance predecessor\n');
  git(['add', 'owned.txt'], { cwd: target }); git(['-c', 'commit.gpgsign=false', 'commit', '-m', 'advance predecessor'], { cwd: target });
  const head = headSha('HEAD', target);
  let ref = 'agent/test-device/one';
  for (const scope of ['second', 'third']) {
    f.run('push', 'origin', `refs/heads/${ref}:refs/heads/${ref}`);
    const prior = records.get(ref, f.root);
    records.putExact({ ...prior, state: 'published', head: ref.endsWith('/one') ? cachedHead : head,
      handoff: prior.handoff ?? { schema: 'agentic-os-provider-handoff/v1', provider: 'github-gh' } }, prior, f.root);
    runPublishedLaneSuccessor({ cwd: target, predecessorRef: ref, scope, explicitHead: head,
      remote: 'origin', protectedRef: f.policy.protectedRef, out: () => {} });
    ref = `agent/test-device/${scope}`;
  }
  f.run('push', 'origin', ':refs/heads/agent/test-device/one');
  const before = f.selected(), record = records.get(ref, f.root);
  await assert.rejects(cmdStart(f.root, ['third', '--device=test-device', '--write=additional.txt',
    `--mission=${before.path}`, '--readmit', `--expected-head=${head}`], f.policy, f.profile, f.services), /exact published predecessor/);
  assert.equal(f.selected().digest, before.digest);
  assert.deepEqual(records.get(ref, f.root), record);
  f.run('push', 'origin', head + ':refs/heads/agent/test-device/one');
  assert.equal(await cmdStart(f.root, ['third', '--device=test-device', '--write=additional.txt',
    `--mission=${before.path}`, '--readmit', `--expected-head=${head}`], f.policy, f.profile, f.services), 0);
  const rows = records.load(f.root).lanes, allocation = f.selected().manifest.allocations[0],
    proves = (older, newer) => git(['merge-base', '--is-ancestor', older, newer], { cwd: f.root, allowFail: true }) !== null;
  assert.equal(rows['agent/test-device/one'].head, cachedHead);
  assert.deepEqual(readmissionPredecessors(rows[ref], rows, allocation, proves),
    [rows[ref].handoff, rows['agent/test-device/second'].handoff]);
  assert.equal(readmissionPredecessors(rows[ref], { ...rows, 'agent/test-device/one': {
    ...rows['agent/test-device/one'], head: 'e'.repeat(40),
  } }, allocation, proves), false);
});

test('older allocation re-admission requires exact base and head ancestry', () => {
  const path = '/repo/lane', base = 'refs/remotes/origin/main', oldBase = 'a'.repeat(40), anchorBase = 'b'.repeat(40), newBase = 'c'.repeat(40);
  const oldHead = 'd'.repeat(40), anchorHead = 'e'.repeat(40), currentHead = 'f'.repeat(40), ref = 'agent/device/current', predecessorRef = 'agent/device/previous';
  const current = { ref, worktree: path, base, baseSha: newBase, head: currentHead, handoff: { schema: 'agentic-os-lane-successor/v1', predecessorRef, predecessorHead: anchorHead } };
  const anchor = { ref: predecessorRef, worktree: path, base, baseSha: anchorBase, head: anchorHead };
  const allocation = { ref: predecessorRef, path, baseRevision: oldBase, headRevision: oldHead }, records = { [ref]: current, [predecessorRef]: anchor };
  const proves = (older, newer) => new Set([`${oldBase}:${anchorBase}`, `${anchorBase}:${newBase}`, `${oldHead}:${anchorHead}`]).has(`${older}:${newer}`);
  assert.equal(readmissionPredecessors(current, records, allocation), false);
  assert.deepEqual(readmissionPredecessors(current, records, allocation, proves), [current.handoff]);
  assert.equal(readmissionPredecessors(current, records, { ...allocation, baseRevision: '9'.repeat(40) }, proves), false);
  assert.equal(readmissionPredecessors(current, { ...records, [predecessorRef]: { ...anchor, head: '8'.repeat(40) } }, allocation, proves), false);
});

test('successor allocation accepts the exact retained predecessor checkpoint at the current lane head', () => {
  const path = '/repo/lane', base = 'refs/remotes/origin/main', revision = 'a'.repeat(40),
    predecessorHead = 'b'.repeat(40), currentHead = 'c'.repeat(40), ref = 'agent/device/current',
    predecessorRef = 'agent/device/previous';
  const handoff = { schema: 'agentic-os-lane-successor/v1', predecessorRef, predecessorHead },
    current = { ref, worktree: path, base, baseSha: revision, head: currentHead, handoff },
    predecessor = { ref: predecessorRef, worktree: path, base, baseSha: revision, head: predecessorHead },
    allocation = { ref: predecessorRef, path, baseRevision: revision, headRevision: currentHead };
  assert.deepEqual(readmissionPredecessors(current, { [ref]: current, [predecessorRef]: predecessor }, allocation,
    (older, newer) => older === newer || older === revision && newer === currentHead), [handoff]);
});

test('readmission accepts a captured allocation checkpoint carried by a later retained candidate', () => {
  const path = '/repo/lane', base = 'refs/remotes/origin/main', baseSha = 'a'.repeat(40),
    checkpointHead = 'b'.repeat(40), anchorHead = 'c'.repeat(40), currentHead = 'd'.repeat(40),
    ref = 'agent/device/current', intermediateRef = 'agent/device/intermediate', allocationRef = 'agent/device/original';
  const handoff = { schema: 'agentic-os-lane-successor/v1', predecessorRef: intermediateRef, predecessorHead: anchorHead },
    current = { ref, worktree: path, base, baseSha, head: currentHead, handoff },
    intermediate = { ref: intermediateRef, worktree: path, base, baseSha, head: anchorHead },
    original = { ref: allocationRef, worktree: path, base, baseSha, head: 'e'.repeat(40) },
    allocation = { ref: allocationRef, path, baseRevision: baseSha, headRevision: checkpointHead },
    proves = (older, newer) => new Set([`${baseSha}:${checkpointHead}`, `${checkpointHead}:${currentHead}`]).has(`${older}:${newer}`);
  assert.deepEqual(readmissionPredecessors(current, { [ref]: current, [intermediateRef]: intermediate, [allocationRef]: original }, allocation, proves), [handoff]);
  assert.equal(readmissionPredecessors(current, { [ref]: current, [intermediateRef]: intermediate, [allocationRef]: original },
    { ...allocation, headRevision: 'f'.repeat(40) }, proves), false);
});

test('successor readmit binds an older active workflow slot to its exact captured checkpoint', () => {
  const path = '/repo/lane', baseSha = 'a'.repeat(40), checkpoint = 'b'.repeat(40),
    recordedHead = 'c'.repeat(40), currentHead = 'd'.repeat(40), ref = 'agent/device/current',
    predecessorRef = 'agent/device/previous', lineage = [{ predecessorRef, predecessorHead: 'e'.repeat(40) }],
    record = { ref, state: 'active', worktree: path, baseSha, head: recordedHead },
    allocation = { ref: predecessorRef, state: 'active', path, worktreeId: 'device--lane', baseRevision: baseSha, headRevision: checkpoint },
    proves = (older, newer) => new Set([`${baseSha}:${checkpoint}`, `${checkpoint}:${recordedHead}`, `${recordedHead}:${currentHead}`]).has(`${older}:${newer}`);
  const input = { record, allocation, path, worktreeId: 'device--lane', head: currentHead, lineage, provesAncestor: proves };
  assert.equal(matchesAllocationCheckpointSuccessor(input), true);
  assert.equal(matchesAllocationCheckpointSuccessor({ ...input, allocation: { ...allocation, baseRevision: 'f'.repeat(40) } }), false);
  assert.equal(matchesAllocationCheckpointSuccessor({ ...input, path: '/other/lane' }), false);
  assert.equal(matchesAllocationCheckpointSuccessor({ ...input, lineage: [] }), false);
  assert.equal(matchesAllocationCheckpointSuccessor({ ...input, provesAncestor: () => false }), false);
});

test('historical larger allowances remain readable but effective admission is capped at five', t => {
  const f = fixture(t), revision = headSha('HEAD', f.root);
  startWorkflow(f.root, f.profile.repository, { revision, planningPath: f.plan, worktreeId: 'test-device--legacy',
    execution: { version: 1, checkoutLimit: 32, dependencies: { version: 1, edges: [] } } });
  const selected = f.selected(), bytes = readFileSync(selected.path, 'utf8');
  assert.equal(selected.manifest.execution.checkoutLimit, 32);
  assert.equal(checkoutCapacity(selected, f.profile.repository, worktrees(f.root)).limit, 5);
  assert.equal(readFileSync(selected.path, 'utf8'), bytes);
});

test('ordinary START restores only a missing cache row bound by its exact mission and preserves authored bytes', async t => {
  for (const outside of [false, true]) {
    const f = fixture(t);
    assert.equal(await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1'), 0);
    const mission = f.selected(), row = mission.manifest.allocations[0];
    records.remove(row.ref, f.root);
    const owned = join(row.path, outside ? 'outside.txt' : 'owned.txt');
    writeFileSync(owned, 'keep this local edit\n');
    const attempt = f.start('one', `--mission=${mission.path}`);
    if (outside) {
      await assert.rejects(attempt, /Preserve authored bytes outside the current reservation/); assert.equal(records.get(row.ref, f.root), null);
      assert.equal(readFileSync(owned, 'utf8'), 'keep this local edit\n');
    } else {
      assert.equal(await attempt, 0); assert.equal(records.get(row.ref, f.root).state, 'active');
      assert.equal(readFileSync(owned, 'utf8'), 'keep this local edit\n');
      assert.equal(f.events.some(line => line.includes('lane-mission-recovery/v1')
        && line.includes('"deploymentAuthority":false')), true);
    }
  }
});

test('mission recovery preserves untracked Markdown drafts and rejects tracked canonical edits', async t => {
  for (const state of ['planning-draft', 'tracked-edit']) {
    const f = fixture(t);
    assert.equal(await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1'), 0);
    const mission = f.selected(), row = mission.manifest.allocations[0];
    records.remove(row.ref, f.root);
    const retainedPath = state === 'planning-draft' ? join(f.root, 'retained-plan.md') : join(f.root, 'owned.txt');
    const retainedBytes = state === 'tracked-edit' ? 'preserve tracked local edit\n' : 'preserve authored planning bytes\n';
    writeFileSync(retainedPath, retainedBytes);
    const attempt = f.start('one', `--mission=${mission.path}`);
    if (state === 'planning-draft') {
      assert.equal(await attempt, 0);
      assert.equal(records.get(row.ref, f.root).state, 'active');
    } else {
      await assert.rejects(attempt);
      assert.equal(records.get(row.ref, f.root), null);
    }
    assert.equal(readFileSync(retainedPath, 'utf8'), retainedBytes);
  }
});

test('mounted lane rebind restores one missing cache row from exact authored bytes at the protected base', async t => {
  const f = fixture(t);
  assert.equal(await f.start('one', `--plan=${f.plan}`, '--checkout-limit=1'), 0);
  const row = f.selected().manifest.allocations[0], bytes = 'authored recovery bytes\n';
  records.remove(row.ref, f.root); writeFileSync(join(row.path, 'owned.txt'), bytes);
  const plan = planLaneRebind({ cwd: f.root, ref: row.ref, mode: 'recertify',
    base: f.policy.protectedRef, baseSha: row.baseRevision, targetPath: row.path,
    expectedHead: row.baseRevision, createdAt: '2026-10-19T00:00:00.000Z' });
  assert.equal(plan.previousRecordSha256, hash('null'));
  assert.deepEqual(plan.writePathsAfter, ['owned.txt']);
  assert.equal(plan.restoredDirtyState, 'exact-local-inventory');
  assert.equal(records.get(row.ref, f.root), null);
  const planPath = join(f.parent, 'mounted-rebind-plan.json');
  writeFileSync(planPath, JSON.stringify(plan));
  const receipt = applyLaneRebind({ cwd: f.root, planPath,
    authorization: `agentic-os:lane-rebind:${plan.digest}`, stopped: true });
  assert.equal(receipt.authoredBytesPreserved, true);
  assert.equal(records.get(row.ref, f.root).state, 'active');
  assert.deepEqual(records.get(row.ref, f.root).writePaths, ['owned.txt']);
  assert.equal(readFileSync(join(row.path, 'owned.txt'), 'utf8'), bytes);
});
