// npm does not check the recorded integrity of a git dependency, so a wrong value can be committed and then
// kept. It may be replaced only by the value of the package rebuilt from the owner's own protected commit.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { remoteRepositoryIdentity } from '../src/github-rest.mjs';

const run = (command, args, options) => execFileSync(command, args,
  { timeout: 60_000, maxBuffer: 256 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'], ...options });

export function assertRepairedIntegrity({ ownerRoot, owner, revision, resolved, integrity }) {
  const refuse = reason => { throw new TypeError('integrity changed for the same pinned owner revision: ' + reason); };
  // A hosted archive download cannot be rebuilt here, so its recorded value stays fixed.
  if (!resolved?.startsWith('git+')) refuse('only a git dependency can be rebuilt and compared');
  const git = (...args) => run('git', ['--no-optional-locks', '-C', ownerRoot, ...args]);
  const workspace = mkdtempSync(join(tmpdir(), 'agentic-package-integrity-'));
  try {
    let archive;
    try {
      const origin = String(git('config', '--get', 'remote.origin.url')).trim();
      if (remoteRepositoryIdentity(origin)?.repository.toLowerCase() !== owner) refuse('the owner checkout is another repository');
      git('merge-base', '--is-ancestor', revision, 'refs/remotes/origin/main');
      archive = git('archive', '--format=tar', revision);
    } catch (error) {
      if (error instanceof TypeError) throw error;
      refuse('the owner checkout does not hold this revision on its protected branch');
    }
    const source = join(workspace, 'source');
    mkdirSync(source);
    run('tar', ['-x', '-C', source], { input: archive });
    const packed = JSON.parse(run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', workspace], { cwd: source }));
    if ((Array.isArray(packed) ? packed[0] : Object.values(packed)[0])?.integrity !== integrity)
      refuse('the new value does not match the package built from the owner commit');
  } finally { rmSync(workspace, { recursive: true, force: true }); }
}
