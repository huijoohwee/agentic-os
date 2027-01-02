/** Owner enrollment for reviewed OS pin updates. Never asserts hosted branch protection. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { closeSync, constants, fstatSync, openSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { gh, lastHttpStatus, lastError } from '../src/github-provider.mjs';

// The neutral registry distribution carries no fleet enrollment or release command.
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
const registry = manifest.name === 'airvio' ? {} :
  JSON.parse(readFileSync(new URL('../catalog/github-private-release.json', import.meta.url)));
const hash = text => createHash('sha256').update(text).digest('hex');
const sha = value => typeof value === 'string' && /^[a-f0-9]{40}$/u.test(value);
const guard = (ok, reason) => {
  if (!ok) throw new Error('blocked-private-release-' + reason);
};
const enrollment = profile => registry[profile.repository];
const upgrade = 'Upgrade to GitHub Pro or make this repository public to enable this feature.';

export function verifyBudget(receipt, scope, now) {
  guard(Object.entries(scope).every(([key, value]) => receipt?.[key] === value), 'scope');
  const age = now - Date.parse(receipt.verifiedAt);
  guard(age >= 0 && age <= 1800000 && new Date(receipt.verifiedAt).toISOString() === receipt.verifiedAt, 'stale');
  guard(receipt.plan === 'free' && receipt.hardCapUsd === 0 && receipt.usageBlocked === true
    && receipt.computeIncludedUsd === 12 && Number.isFinite(receipt.computeUsedUsd)
    && receipt.computeUsedUsd >= 0 && receipt.computeUsedUsd <= 6
    && receipt.storageIncludedGB === 0.5 && Number.isFinite(receipt.storageUsedGB)
    && receipt.storageUsedGB >= 0 && receipt.storageUsedGB <= 0.25, 'budget');
}

/**
 *
 * Use trusted, merged Agentic OS for LAND and END on repositories in `catalog/github-private-release.json`.
 * Review the candidate and owner archive. Set `AGENTIC_OS_PRIVATE_RELEASE_EVIDENCE` to an absolute
 * external 0600 JSON file. Record signed-in GitHub billing and Actions budget observations within 30 minutes.
 * Include account, host-qualified repository, numeric repositoryId, profileDigest, ref, base, head,
 * owner revision and integrity, ISO verifiedAt, plan (free), hardCapUsd (0), usageBlocked (true),
 * computeUsedUsd, computeIncludedUsd (12), storageUsedGB and storageIncludedGB (0.5). Keep half free.
 *
 * This operator gate requires explicit feature denials, pin-only changes and green PR CI.
 * Other writers can still update main. GitHub fences only the source. Verify the squash parent and tree.
 */
function evidence(root) {
  const path = process.env.AGENTIC_OS_PRIVATE_RELEASE_EVIDENCE;
  guard(path, 'missing AGENTIC_OS_PRIVATE_RELEASE_EVIDENCE (see lib/github-private-release.mjs)');
  guard(path && isAbsolute(path) && realpathSync(path) === path
    && !path.startsWith(realpathSync(root) + '/'), 'external-evidence');
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    guard(stat.isFile() && stat.uid === process.getuid() && (stat.mode & 0o777) === 0o600
      && stat.nlink === 1 && stat.size <= 4096, 'evidence-file');
    return JSON.parse(readFileSync(fd, 'utf8'));
  } finally { closeSync(fd); }
}

export function verifyPin(git, entry, {base, head, revision, integrity}) {
  guard(sha(base) && sha(head) && sha(revision) && /^sha512-[A-Za-z0-9+/]{86}==$/u.test(integrity), 'pin');
  git('merge-base', '--is-ancestor', base, head);
  const files = [entry.workflow, 'package-lock.json', 'package.json'];
  guard(git('diff', '--name-only', '--no-renames', base, head).trim() === files.join('\n'), 'scope-files');
  const normalized = [base, head].map(commit => {
    const read = path => git('show', commit + ':' + path);
    const paths = git('ls-tree', '-r', '--name-only', commit, '--', '.github/workflows').trim();
    guard(paths === entry.workflow && files.every(file =>
      git('ls-tree', commit, '--', file).startsWith('100644 blob ')), 'workflows');
    const packageText = read('package.json');
    const url = JSON.parse(packageText).devDependencies['agentic-os'];
    const pin = url.split('/').at(-1);
    const lock = read('package-lock.json');
    const packages = JSON.parse(lock).packages;
    const owner = packages['node_modules/agentic-os'];
    guard(sha(pin) && url === 'https://codeload.github.com/' + manifest.referenceImplementation.harness + '/tar.gz/' + pin
      && packages[''].devDependencies['agentic-os'] === url && owner.resolved === url
      && typeof owner.integrity === 'string' && owner.integrity.length > 0, 'lock');
    if (commit === head) guard(pin === revision && owner.integrity === integrity, 'revision');
    const workflow = read(entry.workflow).replace('owner-reuse@' + pin, 'owner-reuse@PIN');
    guard(hash(workflow) === entry.workflowDigest && read(entry.workflow).includes('owner-reuse@' + pin), 'workflow');
    return [packageText.replace(url, 'URL'), lock.replaceAll(url, 'URL').replace(owner.integrity, 'SRI')];
  });
  guard(JSON.stringify(normalized[0]) === JSON.stringify(normalized[1]), 'pin-only');
}

export function verifyFreeHost(read, scope) {
  const { repository, account, repositoryId, base } = scope;
  const repo = read('');
  guard(repo?.id === repositoryId && 'github.com/' + repo.full_name === repository
    && repo.private === true && repo.visibility === 'private' && repo.owner?.type === 'User'
    && repo.owner.login === account && repo.permissions?.admin === true && repo.fork === false
    && repo.archived === false && repo.disabled === false && repo.default_branch === 'main'
    && repo.allow_squash_merge === true && repo.delete_branch_on_merge === false, 'identity');
  for (const path of ['/branches/main/protection', '/rulesets', '/rules/branches/main']) {
    const denial = read(path, true);
    guard(denial?.status === 403 && denial.message === upgrade && denial.value === null, 'protection');
  }
  const branch = read('/branches/main');
  guard(branch?.name === 'main' && branch.protected === false && branch.protection?.enabled === false
    && branch.commit?.sha === base, 'base');
}

export function verifyPrivateReview(pull, plan, id) {
  guard(plan.mode === 'direct' && plan.method === 'squash' && pull?.number === plan.pr
    && pull.state === 'open' && pull.draft === false && pull.mergeable === true
    && pull.mergeable_state === 'clean' && pull.auto_merge === null
    && pull.head?.repo?.id === id && pull.head.ref === plan.ref && pull.head.sha === plan.head
    && pull.base?.repo?.id === id && pull.base.ref === 'main' && pull.base.sha === plan.base
    && Array.isArray(pull.requested_reviewers) && pull.requested_reviewers.length === 0
    && Array.isArray(pull.requested_teams) && pull.requested_teams.length === 0, 'review');
}

export function verifyRun(read, plan, entry, checks) {
  const reviews = read('/pulls/' + plan.pr + '/reviews?per_page=100');
  guard(Array.isArray(reviews) && reviews.length < 100
    && reviews.every(review => ['COMMENTED', 'APPROVED', 'DISMISSED'].includes(review.state)), 'reviews');
  const [check] = checks;
  guard(checks.length === 1 && check.name === entry.check && check.head_sha === plan.head
    && check.app?.id === 15368 && check.status === 'completed' && check.conclusion === 'success', 'check');
  const prefix = 'https://github.com/' + plan.repository + '/actions/runs/';
  const parts = check.details_url?.startsWith(prefix)
    && /^(\d+)\/job\/(\d+)$/u.exec(check.details_url.slice(prefix.length));
  guard(parts, 'check-link');
  const job = read('/actions/jobs/' + parts[2]);
  const run = read('/actions/runs/' + parts[1]);
  guard(run?.event === 'pull_request' && run.path === entry.workflow && run.head_sha === plan.head
    && run.head_branch === plan.ref && run.repository?.id === entry.id && run.head_repository?.id === entry.id
    && run.status === 'completed' && run.conclusion === 'success' && String(run.id) === parts[1]
    && Number.isSafeInteger(run.run_attempt) && job?.run_id === run.id && job.run_attempt === run.run_attempt && String(job.id) === parts[2]
    && job.status === 'completed' && job.name === entry.check && job.conclusion === 'success' && job.head_sha === plan.head
    && job.check_run_url === 'https://api.github.com/repos/' + plan.repository + '/check-runs/' + check.id, 'run');
}

export function privateBlockers(state, blockers, context) {
  const {profile} = context;
  if (!enrollment(profile)) return blockers;
  guard(state.identityBound === true && state.available === true && state.repo === profile.repository
    && [...state.observationErrors].sort().join() === 'classic-protection,rulesets'
    && [...blockers].sort().join() === 'pull-request,required-checks', 'observations');
  privateGate(context);
  return [];
}

export function privateGate({root, profile, base, head, ref, plan, checks, out}) {
  const entry = enrollment(profile);
  if (!entry) return null;
  const {repository, profileDigest} = profile;
  guard(entry.profileDigest === profileDigest && profile.requiredChecks.join() === entry.check, 'profile');
  const [, account, name] = repository.split('/');
  const scope = {repository, repositoryId: entry.id, account, base, head, ref, profileDigest};
  const receipt = evidence(root);
  verifyBudget(receipt, scope, Date.now());
  const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8', maxBuffer: 500000});
  verifyPin(git, entry, {...receipt, base, head});
  const api = path => gh(['api', '--hostname', 'github.com', path], {cwd: root});
  const read = (path, denied) => {
    const value = api('repos/' + account + '/' + name + path);
    return denied ? {value, status: lastHttpStatus, message: lastError} : value;
  };
  const user = api('user');
  guard(user?.login === account && (!user.plan || user.plan.name === 'free'), 'account');
  verifyFreeHost(read, scope);
  if (plan) verifyRun(read, plan, entry, checks);
  verifyBudget(receipt, scope, Date.now());
  out(JSON.stringify({mode: 'private-free-pin', hostedProtection: false, head, base,
    evidenceDigest: hash(JSON.stringify(receipt)), phase: plan ? 'promotion' : 'publication'}));
  return pull => {
    if (!pull?.merged) return verifyPrivateReview(pull, plan, entry.id);
    guard(sha(pull.merge_commit_sha), 'merge-sha');
    const commit = read('/git/commits/' + pull.merge_commit_sha);
    guard(commit?.parents?.length === 1 && commit.parents[0].sha === base
      && commit.tree?.sha === git('rev-parse', head + '^{tree}').trim(), 'merge-result');
  };
}
