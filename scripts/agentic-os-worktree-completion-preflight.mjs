/** Read-only summary of trusted registered lanes under a worktrees root. */
import { lstatSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { worktrees } from '../src/git.mjs';
import { providerPolicy } from '../src/lane-state.mjs';
import { trustedRepositoryProfile } from '../bin/agentic-os-auxiliary.mjs';
import { inspectCompletionStatus } from '../bin/agentic-os-completion-status.mjs';

const schema = 'agentic-os/worktree-completion-preflight/v1';
const failure = (reason, message) => Object.assign(new Error(message), { reason: `blocked-worktree-preflight-${reason}` });
export function inspectWorktreeCompletionRoot(worktreesRoot) {
  if (typeof worktreesRoot !== 'string' || !isAbsolute(worktreesRoot)) throw failure('root', 'worktrees root must be absolute');
  const root = resolve(worktreesRoot), stat = lstatSync(root, { throwIfNoEntry: false });
  if (!stat?.isDirectory() || stat.isSymbolicLink() || realpathSync(root) !== root || lstatSync(join(root, '.git'), { throwIfNoEntry: false })) throw failure('root', 'root must be a direct non-repository directory without symlinks');
  const rows = [], scanWarnings = { skipped: 0 }, groups = readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  if (groups.length > 8192) throw failure('entry-budget', 'scan exceeds 8,192 root entries');
  for (const group of groups) {
    if (group.isSymbolicLink()) { scanWarnings.skipped += 1; continue; } if (!group.isDirectory()) continue;
    const directory = join(root, group.name), canonical = join(dirname(root), group.name);
    try {
      const profile = trustedRepositoryProfile(canonical).profile, policy = providerPolicy(profile);
      for (const lane of worktrees(canonical).filter(row => dirname(row.path) === directory)) try {
        if (realpathSync(lane.path) !== lane.path || trustedRepositoryProfile(lane.path).profile?.profileDigest !== profile.profileDigest) throw failure('lane-identity', 'registered lane identity or profile changed');
        const status = inspectCompletionStatus(canonical, lane.branch, policy, profile);
        rows.push({ path: lane.path, ref: lane.branch, head: lane.head, status: status.closeout.adlcState, blockers: status.findings.filter(item => item.applicable !== false).map(item => item.code) });
      } catch (error) { rows.push({ path: lane.path, status: 'blocked', reason: error.reason ?? 'completion-observation-failed' }); }
    } catch (error) { scanWarnings.skipped += 1; rows.push({ path: directory, status: 'blocked', reason: error.reason ?? 'repository-observation-failed' }); }
  }
  return { schema, observationOnly: true, authorizesEffects: false, providerCalls: 0, effectsApplied: false, worktreesRoot: root, scanComplete: scanWarnings.skipped === 0, scanWarnings, rows };
}
export function runWorktreeCompletionPreflight(root, out = console.log) {
  try { out(JSON.stringify(inspectWorktreeCompletionRoot(root))); return 0; }
  catch (error) { out(JSON.stringify({ schema, observationOnly: true, authorizesEffects: false, providerCalls: 0, effectsApplied: false, error: error.reason ?? 'blocked-worktree-preflight', message: error.message })); return 1; }
}
export function main(args = process.argv.slice(2), out = console.log, err = console.error) {
  const root = args.length === 2 && args[0] === '--worktrees-root' ? args[1]
    : args.length === 1 && args[0].startsWith('--worktrees-root=') ? args[0].slice(17) : null;
  if (!root) { err('usage: npm run completion:preflight -- --worktrees-root=<absolute-directory>'); return 2; }
  return runWorktreeCompletionPreflight(root, out);
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = main();
