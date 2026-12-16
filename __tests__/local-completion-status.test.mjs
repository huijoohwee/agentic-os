import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runLocal } from '../bin/agentic-os-local.mjs';
import { createRepositoryProfile } from '../src/governance.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

test('local provider dispatches completion status and refuses other completion operations', async t => {
  const parent = mkdtempSync(join(tmpdir(), 'agentic-os-local-completion-status-'));
  const root = join(parent, 'repo'), remote = join(parent, 'remote.git');
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  mkdirSync(root);
  git(parent, 'init', '--quiet', '--bare', '--initial-branch=main', remote);
  git(root, 'init', '--quiet', '--initial-branch=main');
  git(root, 'config', 'user.name', 'Fixture');
  git(root, 'config', 'user.email', 'fixture@example.invalid');
  git(root, 'remote', 'add', 'origin', remote);
  writeFileSync(join(root, 'base.txt'), 'base\n');
  git(root, 'add', 'base.txt');
  git(root, 'commit', '--quiet', '-m', 'base');
  git(root, 'push', '--quiet', 'origin', 'main');
  const profile = createRepositoryProfile({
    repository: pathToFileURL(remote).href,
    canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' },
    adapters: { repository: { id: 'git', version: '1' }, provider: { id: 'local', version: '1' } },
    requiredChecks: [], gates: ['approve'], capabilities: [],
  });
  const dispatched = [];
  const dispatch = () => { dispatched.push(true); return 0; };
  const context = { root, command: 'completion', profile, out: () => {} };

  assert.equal(await runLocal({ ...context, argv: ['status'] }, dispatch), 0);
  assert.deepEqual(dispatched, [true]);
  await assert.rejects(runLocal({ ...context, argv: ['apply'] }, dispatch),
    error => error.reason === 'blocked-local-operation');
  assert.deepEqual(dispatched, [true]);
  assert.equal(git(remote, 'rev-parse', 'refs/heads/main'), git(root, 'rev-parse', 'HEAD'));
});
