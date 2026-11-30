/** Print a canonical profile for bootstrap without mutating files or trust. */
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { createRepositoryProfile, RETAIN_ALL_CLEANUP } from '../src/governance.mjs';
import { GIT_ADAPTER, loadRepositoryProfile, REPOSITORY_PROFILE_FILENAME } from '../src/git-repository.mjs';
import { bindProfileToRemote, remoteRepositoryIdentity } from '../src/github-provider.mjs';
import { headSha, observeGit, observeGitLines, remoteTransport, worktrees } from '../src/git.mjs';
import { bindLocalRemote, localRemote } from '../src/local-provider.mjs';
import { option } from './agentic-os-argv.mjs';

export function firstProfile(root, expected = null) {
  const primary = worktrees(root)[0], branch = primary?.branch;
  if (primary?.path !== root || !branch || !headSha('HEAD', root)) throw new Error('a primary checkout with a committed branch is required');
  if (observeGit(['ls-tree', 'HEAD', '--', REPOSITORY_PROFILE_FILENAME], { cwd: root }))
    throw new Error('restore the committed repository profile before generating a profile');
  const remotes = observeGitLines(['remote'], { cwd: root });
  const upstream = observeGit(['config', '--get', `branch.${branch}.remote`], { cwd: root, allowFail: true });
  const remote = upstream ?? (remotes.length === 1 ? remotes[0] : null);
  if (!remote) throw new Error('the canonical Git remote is missing or ambiguous');
  const { fetchUrl } = remoteTransport(remote, root);
  const local = localRemote(root, fetchUrl), hosted = local ? null : remoteRepositoryIdentity(fetchUrl);
  if (!local && hosted?.host !== 'github.com') throw new Error('cannot detect a supported provider from the remote');
  const repository = (local ?? hosted).repository;
  if (expected !== null && expected !== repository) throw new Error('requested repository differs from observed remote identity');
  const localRef = `refs/heads/${branch}`, remoteRef = `refs/remotes/${remote}/${branch}`;
  const canonical = local ? observeGit(['symbolic-ref', '--quiet', 'HEAD'], { cwd: local.directory, allowFail: true })
    : observeGit(['symbolic-ref', '--quiet', `refs/remotes/${remote}/HEAD`], { cwd: root, allowFail: true });
  if (canonical !== (local ? localRef : remoteRef) || !headSha(remoteRef, root))
    throw new Error('canonical remote HEAD and tracking branch must be observable in this checkout');
  const manifest = local && observeGit(['ls-tree', 'HEAD', '--', 'package.json'], { cwd: root });
  if (manifest && !/^100(?:644|755) blob /u.test(manifest)) throw new Error('committed manifest must be a regular file');
  const scripts = manifest ? JSON.parse(observeGit(['show', 'HEAD:package.json'], { cwd: root, maxBuffer: 256_000 })).scripts : null;
  const requiredChecks = ['check', 'test'].filter(name => typeof scripts?.[name] === 'string');
  return createRepositoryProfile({ repository, canonical: { localRef, remoteRef }, requiredChecks,
    adapters: { repository: GIT_ADAPTER, provider: { id: local ? 'local' : 'github', version: '1' } },
    cleanup: RETAIN_ALL_CLEANUP, ...(local ? { gates: ['approve'] } : {}),
    capabilities: local ? [] : ['protected-integration:pull-request'] });
}

export function runProfileInit(root, argv, out) {
  const expected = option(argv, 'repository');
  let profile;
  if (lstatSync(join(root, REPOSITORY_PROFILE_FILENAME), { throwIfNoEntry: false })) {
    const { profileDigest: omitted, ...source } = loadRepositoryProfile({ repository: root });
    profile = createRepositoryProfile({ ...source, repository: expected ?? source.repository });
  } else profile = firstProfile(root, expected);
  if (profile.adapters.provider?.id === 'github') bindProfileToRemote(profile, root);
  if (profile.adapters.provider?.id === 'local') bindLocalRemote(root, profile);
  out(JSON.stringify(profile, null, 2));
  return 0;
}
