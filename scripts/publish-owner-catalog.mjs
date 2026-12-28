import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { serialize, sources } from './check-owner-reuse.mjs';
import { planLocalProjections, refreshOwnerCatalog } from './refresh-owner-catalog.mjs';

const repository = 'huijoohwee/agentic-os';
const oid = /^[a-f0-9]{40}$/u;
const branchPrefix = 'agent/owner-catalog-';
const branchPattern = /^agent\/owner-catalog-([a-f0-9]{12})-([a-f0-9]{12})$/u;
const title = 'Refresh enrolled owner catalog';
const catalogPath = 'catalog/owner-reuse.json';
const command = (cwd, executable, ...args) => execFileSync(executable, args, {
  cwd, encoding: 'utf8', timeout: 120_000, maxBuffer: 16 * 1024 * 1024,
}).trimEnd();
const api = (root, endpoint) => JSON.parse(command(root, 'gh', 'api', endpoint));
const content = (root, repo, rev, path) => {
  const row = api(root, `repos/${repo}/contents/${path}?ref=${rev}`);
  if (row.type !== 'file' || row.encoding !== 'base64' || row.size > 500_000) throw Error(`Invalid Git file ${path}`);
  return JSON.parse(Buffer.from(row.content, 'base64').toString('utf8'));
};
const output = values => {
  if (!process.env.GITHUB_OUTPUT) return;
  if (Object.values(values).some(value => /[\r\n]/u.test(String(value)))) throw Error('Invalid output');
  writeFileSync(process.env.GITHUB_OUTPUT, Object.entries(values).map(([k,v]) => `${k}=${v}\n`).join(''), { flag: 'a' });
};

export function relevantOwnerPaths(owner, paths) {
  if (!Object.hasOwn(sources, owner)) throw Error('Unknown owner');
  return paths.some(path => (sources[owner].test(path) && !/\.(?:test|spec)\./u.test(path))
    || owner === 'agentic-gateway' && ['references/index.json', 'references/pin.json'].includes(path));
}

function main(root, repo) {
  const settings = api(root, `repos/${repo}`), branch = api(root, `repos/${repo}/branches/main`);
  if (settings.visibility !== 'public' || settings.default_branch !== 'main' || !branch.protected
    || !oid.test(branch.commit?.sha ?? '')) throw Error(`Expected public protected main: ${repo}`);
  return { revision: branch.commit.sha, settings };
}

function proveChecks(root, repo, revision) {
  const profile = content(root, repo, revision, '.agentic-os.json');
  if (profile.repository?.toLowerCase() !== `github.com/${repo.toLowerCase()}` || !profile.requiredChecks?.length)
    throw Error(`Missing owner release profile: ${repo}`);
  const runs = JSON.parse(command(root, 'gh', 'run', 'list', '--repo', repo, '--commit', revision,
    '--branch', 'main', '--event', 'push', '--limit', '100', '--json', 'databaseId,headSha,status,conclusion'));
  const passed = new Set();
  for (const run of runs.filter(r => r.headSha === revision && r.status === 'completed' && r.conclusion === 'success')) {
    const jobs = api(root, `repos/${repo}/actions/runs/${run.databaseId}/jobs?per_page=100`).jobs;
    for (const job of jobs) if (job.status === 'completed' && job.conclusion === 'success') passed.add(job.name);
  }
  if (profile.requiredChecks.some(name => !passed.has(name))) throw Error(`Protected push checks are not green: ${repo}@${revision}`);
}

function clone(workspace, owner) {
  command(workspace, 'git', 'clone', '--quiet', '--filter=blob:none', '--no-checkout', '--single-branch',
    '--branch', 'main', '--no-tags', `https://github.com/huijoohwee/${owner}.git`, join(workspace, owner));
}

export function discoverOwners(policy, observe) {
  const targets = {};
  for (const owner of Object.keys(sources)) {
    const prior = policy.pins[owner];
    if (!oid.test(prior ?? '')) throw Error(`Invalid owner pin: ${owner}`);
    const current = observe('main', owner);
    if (!oid.test(current)) throw Error(`Invalid protected revision: ${owner}`);
    if (current === prior) continue;
    const comparison = observe('compare', owner, prior, current);
    if (comparison.status !== 'ahead' || comparison.mergeBase !== prior)
      throw Error(`Owner pin is not an ancestor of protected main: ${owner}`);
    // GitHub limits compare files to 300. A full list takes the Git path.
    if (comparison.paths.length < 300 && !relevantOwnerPaths(owner, comparison.paths)) continue;
    observe('checks', owner, current);
    targets[owner] = current;
  }
  return targets;
}

function prepare(root) {
  const base = main(root, repository).revision;
  if (command(root, 'git', 'rev-parse', 'HEAD') !== base) throw Error('OS main moved before preparation');
  const policy = JSON.parse(readFileSync(join(root, catalogPath)));
  const targets = discoverOwners(policy, (operation, owner, prior, current) => {
    const repo = `huijoohwee/${owner}`;
    if (operation === 'main') return main(root, repo).revision;
    if (operation === 'checks') return proveChecks(root, repo, prior);
    const comparison = api(root, `repos/${repo}/compare/${prior}...${current}?per_page=100`);
    if (!Array.isArray(comparison.files)) throw Error(`Missing comparison files: ${repo}`);
    return { status: comparison.status, mergeBase: comparison.merge_base_commit?.sha,
      paths: comparison.files.flatMap(file => [file.filename, ...(file.previous_filename ? [file.previous_filename] : [])]) };
  });
  if (!Object.keys(targets).length) return { changed: false, base };
  const workspace = mkdtempSync(join(tmpdir(), 'owner-catalog-'));
  try {
    symlinkSync(root, join(workspace, 'agentic-os'), 'dir');
    for (const owner of Object.keys(targets)) clone(workspace, owner);
    if (targets['agentic-gateway']) {
      for (const owner of new Set(policy.references.map(ref => ref.owner))) {
        if (owner !== 'agentic-os' && !Object.hasOwn(targets, owner)) clone(workspace, owner);
      }
    }
    process.env.AOS_CATALOG_BUILD = '1';
    const result = refreshOwnerCatalog(workspace, policy, targets);
    if (!result.changed.length) return { changed: false, base };
    const projections = planLocalProjections(workspace, root, policy, result.policy);
    writeFileSync(join(root, catalogPath), serialize(result.policy));
    for (const [path, bytes] of Object.entries(projections)) writeFileSync(join(root, path), bytes);
    command(root, 'git', 'add', '--', catalogPath, ...Object.keys(projections));
    if (command(root, 'git', 'diff', '--name-only') || command(root, 'git', 'ls-files', '--others', '--exclude-standard'))
      throw Error('Unexpected changes after preparing owner catalog');
    command(root, 'git', 'diff', '--cached', '--check');
    return { changed: true, base, tree: command(root, 'git', 'write-tree'), targets };
  } finally { rmSync(workspace, { recursive: true, force: true }); }
}

// Service notices from GitHub Apps are not discussion. A person's comment, any review or an unread comment is.
export const hasDiscussion = (pull, comments, reviews) => Boolean(pull.review_comments || reviews.length
  || comments.length !== pull.comments || comments.some(comment => comment.user?.type !== 'Bot'));

function preserveCandidate(root, pull, base, tree) {
  const match = branchPattern.exec(pull.head.ref);
  const endpoint = `repos/${repository}/pulls/${pull.number}`;
  const commits = api(root, `${endpoint}/commits`);
  const [commit] = commits;
  if (!match || pull.title !== title || commits.length !== 1 || commit?.sha !== pull.head.sha
    || commit.commit.message !== title || commit.parents.length !== 1
    || !commit.parents[0].sha.startsWith(match[1]) || !commit.commit.tree.sha.startsWith(match[2]))
    throw Error('Existing catalog candidate is not a single generated commit');
  if (commit.parents[0].sha === base && commit.commit.tree.sha === tree) {
    armMerge(root, String(pull.number), pull.head.sha);
    return pull.html_url;
  }
  command(root, 'git', 'merge-base', '--is-ancestor', commit.parents[0].sha, base);
  const current = api(root, endpoint);
  if (current.state !== 'open' || current.head.sha !== pull.head.sha || current.body !== pull.body
    || hasDiscussion(current, api(root, `repos/${repository}/issues/${pull.number}/comments?per_page=100`),
      api(root, `${endpoint}/reviews`)))
    throw Error('Existing catalog candidate has changed or has discussion');
  command(root, 'gh', 'pr', 'close', String(pull.number), '--repo', repository);
  return null;
}

function armMerge(root, pull, head) {
  try {
    command(root, 'gh', 'pr', 'merge', pull, '--repo', repository, '--auto', '--squash', '--match-head-commit', head);
  } catch (error) {
    const current = JSON.parse(command(root, 'gh', 'pr', 'view', pull, '--repo', repository,
      '--json', 'headRefOid,state,autoMergeRequest'));
    if (current.headRefOid !== head || (current.state !== 'MERGED' && !current.autoMergeRequest)) throw error;
  }
}

function publish(root, actor, prepared, local = false) {
  const { base, tree, targets } = prepared;
  const identity = local ? api(root, 'user') : null;
  if (local && identity.login !== actor) throw Error('Local publisher identity changed');
  if (!/^[a-z0-9][a-z0-9.-]*$/iu.test(actor) || ![base, tree].every(x => oid.test(x))) throw Error('Invalid publication identity');
  const author = local ? actor : `${actor}[bot]`;
  const current = main(root, repository);
  if (!current.settings.allow_auto_merge || !current.settings.allow_squash_merge || current.revision !== base
    || command(root, 'git', 'rev-parse', 'HEAD') !== base || command(root, 'git', 'write-tree') !== tree)
    throw Error('OS publication base or candidate moved');
  for (const [owner, revision] of Object.entries(targets)) {
    if (main(root, `huijoohwee/${owner}`).revision !== revision) throw Error(`Owner moved: ${owner}`);
  }
  const pulls = JSON.parse(command(root, 'gh', 'api', '--paginate', '--slurp',
    `repos/${repository}/pulls?state=open&base=main&per_page=100`)).flat()
    .filter(pr => pr.head.ref.startsWith(branchPrefix));
  if (pulls.length > 1 || pulls.some(pr => pr.user.login !== author || pr.head.repo.full_name !== repository))
    throw Error('Owner catalog publication namespace is already occupied');
  if (pulls.length) {
    const existing = preserveCandidate(root, pulls[0], base, tree);
    if (existing) return { pr: existing };
  }
  const branch = branchPrefix + base.slice(0, 12) + '-' + tree.slice(0, 12);
  command(root, 'git', 'switch', '-c', branch);
  const email = local ? `${identity.id}+${actor}@users.noreply.github.com` : `${author}@users.noreply.github.com`;
  command(root, 'git', '-c', `user.name=${author}`, '-c', `user.email=${email}`,
    'commit', '-m', 'Refresh enrolled owner catalog');
  const head = command(root, 'git', 'rev-parse', 'HEAD');
  if (!local) command(root, 'gh', 'auth', 'setup-git', '--hostname', 'github.com');
  command(root, 'git', 'push', 'origin', `HEAD:refs/heads/${branch}`);
  const body = `---\naction: /change\nscope: "#owner.catalog.refresh"\nactor: "@${actor}"\nbase_sha: "${base}"\n---\n\nRefresh enrolled owner catalog from exact protected Git revisions.\n`;
  const pr = command(root, 'gh', 'pr', 'create', '--repo', repository, '--base', 'main', '--head', branch,
    '--title', title, '--body', body);
  armMerge(root, pr, head);
  return { pr, head };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [mode, file, app] = process.argv.slice(2), root = process.cwd();
  if (mode === 'prepare' && file) {
    const result = prepare(root);
    writeFileSync(file, JSON.stringify(result));
    output({ changed: String(result.changed) });
    console.log(JSON.stringify(result));
  } else if (mode === 'publish' && file && app) console.log(JSON.stringify(publish(root, app, JSON.parse(readFileSync(file)))));
  else if (mode === 'publish-local' && file && !app) {
    const { login } = api(root, 'user');
    console.log(JSON.stringify(publish(root, login, JSON.parse(readFileSync(file)), true)));
  }
  else throw Error('Expected prepare <receipt> or publish <receipt> <app>');
}
