import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { assertRepairedIntegrity } from '../lib/package-integrity.mjs';

test('a recorded integrity is replaced only by the package built from the owner protected commit', t => {
  const ownerRoot = mkdtempSync(join(tmpdir(), 'integrity-owner-'));
  t.after(() => rmSync(ownerRoot, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', ownerRoot, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args]).toString().trim();
  const commit = (name, version) => {
    writeFileSync(join(ownerRoot, 'package.json'), JSON.stringify({ name, version }));
    git('add', '.');
    git('commit', '-qm', version);
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  git('remote', 'add', 'origin', 'https://github.com/example/owner.git');
  const revision = commit('owner', '1.0.0');
  git('update-ref', 'refs/remotes/origin/main', revision);
  const integrity = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--json'], { cwd: ownerRoot, stdio: 'pipe' }))[0].integrity;
  const proof = { ownerRoot, owner: 'github.com/example/owner', revision, integrity,
    resolved: 'git+ssh://git@github.com/example/owner.git#' + revision };

  assert.doesNotThrow(() => assertRepairedIntegrity(proof));
  const refused = change => assert.throws(() => assertRepairedIntegrity({ ...proof, ...change }), /integrity changed for the same pinned owner revision/u);
  refused({ integrity: 'sha512-' + 'A'.repeat(86) + '==' });
  refused({ resolved: 'https://codeload.github.com/example/owner/tar.gz/' + revision });
  refused({ owner: 'github.com/example/other' });
  refused({ revision: commit('owner', '1.0.1') });
});
