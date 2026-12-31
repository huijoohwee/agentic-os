/**
 * Weekly proof that the affected-test selection is complete. Every suite runs once in a private clone. The disk's access
 * times show which repository files it, or any process it started, really read. A file whose change would not select that
 * suite is a gap: a pull request could turn green without it.
 */
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkInputResolver, selectTests, slowSuites } from '../bin/agentic-os-test-impact.mjs';
import { executionEnvironment } from '../bin/agentic-os-test-inputs.mjs';
import { failureReport, runCheckPool } from '../bin/agentic-os-tests.mjs';

const WORKERS = 4, OLD_SECONDS = 1_600_000_000, SUITE_MS = 540_000;
/** A suite that reads a fifth of the repository copies, packs or scans it, so its reads do not show use. Its inputs are declared by hand. */
const scans = (files, paths) => paths.length >= files.size / 5;
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });

/** Reads that would not select their suite. `reads` maps each suite to the repository files it opened. */
export function inputGaps(files, reads) {
  const inputs = checkInputResolver(files, { rules: false }), selected = new Map(), gaps = [];
  const selects = (path, suite) => {
    if (!selected.has(path)) selected.set(path, new Set(selectTests({ before: files, after: files, changed: [path] }).suites.map(row => row.path)));
    return selected.get(path).has(suite);
  };
  for (const [suite, paths] of reads) {
    if (scans(files, paths)) continue;
    const known = new Set(inputs(suite).paths), missing = paths.filter(path => !known.has(path) && !selects(path, suite));
    if (missing.length) gaps.push({ suite, missing });
  }
  return gaps;
}

/** Give every file one old access time; whatever is newer afterwards was read. */
const reset = (root, paths) => { for (const path of paths) utimesSync(join(root, path), OLD_SECONDS, lstatSync(join(root, path)).mtimeMs / 1000); };
const opened = (root, paths) => paths.filter(path => !existsSync(join(root, path)) || Math.floor(lstatSync(join(root, path)).atimeMs / 1000) !== OLD_SECONDS);

function assertAccessTimes(directory) {
  writeFileSync(join(directory, 'probe'), 'probe'); reset(directory, ['probe']);
  if (opened(directory, ['probe']).length) throw new Error('blocked-input-audit: this disk does not keep access times');
  readFileSync(join(directory, 'probe'));
  if (!opened(directory, ['probe']).length) throw new Error('blocked-input-audit: this disk does not record reads');
}

function run(cwd, suite) {
  return new Promise(done => {
    const child = spawn(process.execPath, ['--test', '--test-reporter=tap', '--test-concurrency=1', suite],
      { cwd, env: executionEnvironment(), stdio: ['ignore', 'pipe', 'ignore'], timeout: SUITE_MS });
    const output = []; child.stdout.on('data', bytes => output.push(bytes));
    child.once('close', code => done({ code, output: Buffer.concat(output).toString('utf8') }));
  });
}

export async function auditSuiteInputs(root, out = console.log) {
  if (git(root, 'status', '--porcelain')) throw new Error('blocked-input-audit: commit first, because the suites run in clones of the last commit');
  const parent = mkdtempSync(join(tmpdir(), 'agentic-os-input-audit-'));
  try {
    assertAccessTimes(parent);
    const paths = git(root, 'ls-files', '-z').split('\0').filter(Boolean), origin = git(root, 'config', '--get', 'remote.origin.url').trim();
    const files = new Map(paths.map(path => [path, { text: readFileSync(join(root, path), 'utf8') }])), slow = slowSuites(files);
    const clones = Array.from({ length: WORKERS }, (_, index) => {
      const clone = join(parent, String(index), 'agentic-os');
      git(root, 'clone', '--quiet', '--no-hardlinks', root, clone); git(clone, 'remote', 'set-url', 'origin', origin);
      git(clone, 'config', 'core.trustctime', 'false'); // Resetting access times must not make Git read every file again.
      cpSync(join(root, 'node_modules'), join(clone, 'node_modules'), { recursive: true });
      return clone;
    });
    const reads = new Map(), failed = [], checks = paths.filter(path => /^__tests__\/[^/]+\.test\.mjs$/u.test(path))
      .map(name => ({ name, estimatedMs: slow[name] ?? 3_000 }));
    await runCheckPool(checks, async ({ name }) => {
      const clone = clones.pop();
      reset(clone, paths);
      const result = await run(clone, name);
      reads.set(name, opened(clone, paths)); clones.push(clone);
      if (result.code !== 0) { failed.push(name); out(`${name}: exit ${result.code}\n${failureReport(result.output)}`); }
      return true;
    }, WORKERS);
    const gaps = inputGaps(files, reads);
    for (const { suite, missing } of gaps) out(`${suite} reads files that do not select it: ${missing.join(', ')}`);
    out(JSON.stringify({ schema: 'agentic-os/suite-input-audit/v1', authority: false, suites: reads.size, failed: failed.sort(), gaps: gaps.length,
      unchecked: [...reads].filter(([, paths]) => scans(files, paths)).map(([suite]) => suite).sort() }));
    return failed.length || gaps.length ? 1 : 0;
  } finally { rmSync(parent, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  process.exitCode = await auditSuiteInputs(fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/u, ''));
