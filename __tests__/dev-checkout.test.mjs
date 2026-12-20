import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { assertDevCheckout, observeDevCheckout } from '../lib/dev-checkout.mjs';

test('dev binds the launching checkout even when another worktree has the same revision', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dev-checkout-')));
  const root = join(dir, 'repo'), other = join(dir, 'other');
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    git(dir, 'init', root);
    git(root, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--allow-empty', '-m', 'initial');
    git(root, 'worktree', 'add', '--detach', other);
    const { revision } = observeDevCheckout(root);
    const env = { AGENTIC_OS_DEV_ROOT: root, AGENTIC_OS_DEV_REVISION: revision };
    assert.equal(assertDevCheckout(root, { cwd: root, env }).revision, revision);
    assert.throws(() => assertDevCheckout(other, { cwd: other, env }), /differs/u);
    assert.throws(() => assertDevCheckout(root, { cwd: other, env }), /differs/u);
    assert.throws(() => assertDevCheckout(root, { cwd: root, env: { ...env, AGENTIC_OS_DEV_REVISION: '0'.repeat(40) } }), /differs/u);
    writeFileSync(join(root, 'tracked'), 'one');
    git(root, 'add', 'tracked');
    assert.throws(() => assertDevCheckout(root, { cwd: root, env }), /differs/u);
    assert.equal(assertDevCheckout(root, { cwd: root, env: {} }).dirty, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
