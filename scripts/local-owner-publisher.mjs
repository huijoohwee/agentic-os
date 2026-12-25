import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repository = 'huijoohwee/agentic-os';
const label = 'com.agentic-os.owner-catalog-publisher';
const home = homedir();
const support = join(home, 'Library/Application Support/agentic-os/owner-publisher');
const plist = join(home, 'Library/LaunchAgents', label + '.plist');
const domain = `gui/${userInfo().uid}`;
const script = fileURLToPath(import.meta.url);
const installedEntry = join(support, 'local-owner-publisher.mjs');
const run = (exe, args, cwd = process.cwd()) => execFileSync(exe, args, {
  cwd, encoding: 'utf8', timeout: 900_000, maxBuffer: 16 * 1024 * 1024,
  stdio: ['ignore', 'pipe', 'pipe'],
}).trim();
const gh = (...args) => run('gh', args);

// The hosted publisher remains primary. A local run handles its observed publication failure.
export function fallbackDecision(runs, jobs) {
  const events = runs.filter(row => row.event !== 'pull_request');
  if (events.some(row => row.status !== 'completed')) return 'hosted-running';
  const latest = events[0];
  if (!latest) return 'no-hosted-observation';
  if (latest.conclusion === 'success') return 'hosted-healthy';
  if (latest.conclusion === 'failure' && jobs.some(job => job.name === 'refresh'
    && job.steps?.some(step => step.name === 'Acquire the existing publisher for the owner repository'
      && step.conclusion === 'failure'))) return 'local-publish';
  return 'hosted-failure-needs-review';
}

function observe() {
  const runs = JSON.parse(gh('run', 'list', '--repo', repository, '--workflow', 'refresh-owner-catalog.yml',
    '--limit', '20', '--json', 'databaseId,status,conclusion,event'));
  const latest = runs.find(row => row.event !== 'pull_request');
  const jobs = latest?.status === 'completed' && latest.conclusion === 'failure'
    ? JSON.parse(gh('run', 'view', String(latest.databaseId), '--repo', repository, '--json', 'jobs')).jobs : [];
  return fallbackDecision(runs, jobs);
}

function publish() {
  const decision = observe();
  if (decision !== 'local-publish') return { status: decision };
  mkdirSync(support, { recursive: true });
  const lock = join(support, 'run.lock');
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code === 'EEXIST') return { status: 'local-run-in-progress', lock };
    throw error;
  }
  let temp;
  try {
    temp = mkdtempSync(join(tmpdir(), 'agentic-owner-publish-'));
    const root = join(temp, 'owner'), receipt = join(temp, 'receipt.json');
    run('git', ['clone', '--quiet', '--filter=blob:none', '--single-branch', '--no-tags', '--branch', 'main',
      `https://github.com/${repository}.git`, root]);
    if (script === installedEntry) installEntry(join(root, 'scripts/local-owner-publisher.mjs'), installedEntry);
    const prepared = JSON.parse(run(process.execPath, ['scripts/publish-owner-catalog.mjs', 'prepare', receipt], root));
    if (!prepared.changed) return { status: 'current', base: prepared.base };
    if (observe() !== 'local-publish') return { status: 'hosted-state-changed' };
    return { status: 'published', ...JSON.parse(run(process.execPath,
      ['scripts/publish-owner-catalog.mjs', 'publish-local', receipt], root)) };
  } finally {
    if (temp) rmSync(temp, { recursive: true, force: true });
    rmSync(lock, { recursive: true });
  }
}

const xml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
export function launchAgentXml(node, entry, path, log) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(entry)}</string><string>run</string></array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(path)}</string></dict>
<key>StartInterval</key><integer>21600</integer><key>RunAtLoad</key><true/>
<key>StandardOutPath</key><string>${xml(log)}</string><key>StandardErrorPath</key><string>${xml(log)}</string>
</dict></plist>\n`;
}

// Deploy the exact protected source bytes outside the Documents checkout for launchd.
export function installEntry(source, target) {
  const bytes = readFileSync(source);
  try {
    if (readFileSync(target).equals(bytes)) return false;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const staged = target + '.' + process.pid + '.tmp';
  writeFileSync(staged, bytes, { flag: 'wx' });
  try { renameSync(staged, target); }
  finally { rmSync(staged, { force: true }); }
  return true;
}

function install() {
  if (process.platform !== 'darwin') throw Error('The user-level scheduler requires macOS');
  const root = resolve(dirname(script), '..');
  if (run('git', ['rev-parse', '--show-toplevel'], root) !== root
    || run('git', ['status', '--porcelain=v1', '--untracked-files=no'], root)
    || run('git', ['rev-parse', 'HEAD'], root) !== gh('api', `repos/${repository}/branches/main`, '--jq', '.commit.sha'))
    throw Error('Install from the clean, current protected owner checkout');
  const path = [dirname(process.execPath), dirname(run('/usr/bin/which', ['gh'])),
    '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'].filter((v, i, a) => a.indexOf(v) === i).join(delimiter);
  const log = join(home, 'Library/Logs', label + '.log');
  const content = launchAgentXml(process.execPath, installedEntry, path, log);
  const legacy = launchAgentXml(process.execPath, script, path, log);
  mkdirSync(dirname(plist), { recursive: true });
  mkdirSync(support, { recursive: true });
  let existing = null;
  try { existing = readFileSync(plist, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (existing !== null && existing !== content && existing !== legacy)
    throw Error('Existing launch agent differs; inspect it before replacing');
  if (existing === legacy && existing !== content && status().loaded)
    run('launchctl', ['bootout', domain + '/' + label]);
  installEntry(script, installedEntry);
  if (existing === null) writeFileSync(plist, content, { flag: 'wx' });
  else if (existing !== content) writeFileSync(plist, content);
  if (!status().loaded) run('launchctl', ['bootstrap', domain, plist]);
  return status();
}

function status() {
  try {
    const output = run('launchctl', ['print', `${domain}/${label}`]);
    return { loaded: true, state: output.match(/state = ([^\n]+)/u)?.[1] ?? null,
      lastExit: output.match(/last exit code = ([^\n]+)/u)?.[1] ?? null };
  } catch (error) {
    if (error.status === 113) return { loaded: false };
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const mode = process.argv[2];
  const result = mode === 'run' ? publish() : mode === 'check' ? { status: observe() }
    : mode === 'install' ? install() : mode === 'status' ? status() : null;
  if (!result) throw Error('Expected run, check, install or status');
  console.log(JSON.stringify(result));
}
