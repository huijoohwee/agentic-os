#!/usr/bin/env node
// Advisory, authority-free --write scope suggester from static import edges, impact contracts, and active worktrees.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyWriteSet } from '../src/autonomy-class.mjs';
import { headSha, observeGitLines, worktreeCleanupRisks, worktrees } from '../src/git.mjs';
import { isLaneRef } from '../src/lane-id.mjs';
import { load as loadLaneRecords } from '../src/lane-records.mjs';
import { committedLanePaths, parseWritePaths, pathsOverlap } from '../src/worktree.mjs';

export const WRITE_SCOPE_SUGGESTION_SCHEMA = 'agentic-os/write-scope-suggestion/v1';
const CODE_EXT = /\.(?:[cm]?[jt]sx?)$/u;
const TEST_FILE = /(?:^|\/)(?:__tests__|test)\/.*\.(?:test|spec)\.[cm]?[jt]sx?|\.(?:test|spec)\.[cm]?[jt]sx?$/u;
const IMPORT_RE = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/gu;
const normRel = p => p.replaceAll('\\', '/').replace(/^\.\//u, '');

function resolveRelative(importer, specifier, trackedSet) {
  const base = normalize(join(dirname(importer), specifier)).replaceAll('\\', '/');
  const candidates = [base, `${base}.mjs`, `${base}.js`, `${base}.ts`, `${base}.tsx`, `${base}.cjs`, `${base}/index.mjs`, `${base}/index.js`, `${base}/index.ts`];
  if (/\.[cm]?js$/u.test(base)) candidates.push(base.replace(/\.[cm]?js$/u, '.ts'), base.replace(/\.[cm]?js$/u, '.mts'));
  return candidates.find(c => trackedSet.has(c)) ?? null;
}

export function discoverStaticImportClosure({ root, seedPaths, maxHops = 1, includeTests = true, impactClosure = null }) {
  const repoRoot = resolve(root);
  const seeds = parseWritePaths(Array.isArray(seedPaths) ? seedPaths.join(',') : String(seedPaths ?? ''));
  if (!Number.isInteger(maxHops) || maxHops < 0 || maxHops > 4) throw new RangeError('maxHops must be 0..4');
  const tracked = observeGitLines(['ls-files'], { cwd: repoRoot });
  const trackedSet = new Set(tracked);
  if (impactClosure && typeof impactClosure === 'object') {
    return Object.freeze({
      source: 'precomputed-impact-closure', snapshotDigest: impactClosure.snapshotDigest ?? null, trackedSet,
      editCandidates: Object.freeze([...new Set([...seeds, ...(impactClosure.editCandidates ?? []).map(normRel)])].sort()),
      affectedTests: Object.freeze(includeTests ? [...new Set((impactClosure.affectedTests ?? []).map(normRel))].sort() : []),
    });
  }
  const reverseDeps = new Map();
  for (const file of tracked) {
    if (!CODE_EXT.test(file) || file.startsWith('__tests__/fixtures/')) continue;
    let src = '';
    try { src = readFileSync(join(repoRoot, file), 'utf8'); } catch { continue; }
    for (const m of src.matchAll(IMPORT_RE)) {
      const target = resolveRelative(file, m[1] ?? m[2], trackedSet);
      if (!target) continue;
      if (!reverseDeps.has(target)) reverseDeps.set(target, new Set());
      reverseDeps.get(target).add(file);
    }
  }
  const visited = new Set(seeds);
  let frontier = [...seeds];
  for (let hop = 0; hop < maxHops && frontier.length > 0; hop += 1) {
    const next = [];
    for (const item of frontier) {
      for (const imp of reverseDeps.get(item) ?? []) {
        if (!TEST_FILE.test(imp) && !visited.has(imp)) { visited.add(imp); next.push(imp); }
      }
    }
    frontier = next;
  }
  const tests = new Set(seeds.filter(p => TEST_FILE.test(p)));
  if (includeTests) {
    for (const item of visited) {
      for (const imp of reverseDeps.get(item) ?? []) if (TEST_FILE.test(imp)) tests.add(imp);
    }
    const contractsFile = join(repoRoot, 'test/impact-contracts.json');
    if (existsSync(contractsFile)) {
      try {
        const contracts = JSON.parse(readFileSync(contractsFile, 'utf8'));
        for (const rule of contracts.rules ?? []) {
          if ((rule.inputs ?? []).some(inp => [...visited].some(p => pathsOverlap(p, inp.replace(/\/$/u, ''))))) {
            for (const t of rule.tests ?? []) {
              const candidate = t.startsWith('__tests__/') ? t : `__tests__/${t}`;
              if (trackedSet.has(candidate)) tests.add(candidate);
            }
          }
        }
        for (const [depKey, depInputs] of Object.entries(contracts.dependencies ?? {})) {
          if (TEST_FILE.test(depKey) && trackedSet.has(depKey) && (depInputs ?? []).some(inp => [...visited].some(p => pathsOverlap(p, inp.replace(/\/$/u, ''))))) {
            tests.add(depKey);
          }
        }
      } catch { /* advisory fallback */ }
    }
  }
  const editCandidates = [...visited].filter(p => !TEST_FILE.test(p) || seeds.includes(p)).sort();
  return Object.freeze({
    source: 'local-static-import-scan', snapshotDigest: null, trackedSet,
    editCandidates: Object.freeze(editCandidates), affectedTests: Object.freeze([...tests].sort()),
  });
}

function inspectActiveOverlaps(repoRoot, writePaths, protectedRef = 'refs/heads/main') {
  const overlaps = [];
  let lanes = {};
  try { lanes = loadLaneRecords(repoRoot).lanes ?? {}; } catch { lanes = {}; }
  const protectedSha = headSha(protectedRef, repoRoot);
  for (const entry of worktrees(repoRoot)) {
    if (!isLaneRef(entry.branch)) continue;
    const reserved = (lanes[entry.branch]?.writePaths ?? []).flatMap(p => parseWritePaths(p));
    let observed = { tracked: [], owned: [], hidden: [] };
    try { observed = worktreeCleanupRisks(entry.path, { includeIgnored: false }); } catch { /* unmounted */ }
    const committed = protectedSha ? committedLanePaths(`refs/heads/${entry.branch}`, protectedSha, repoRoot) : [];
    const occupied = [...new Set([...reserved, ...observed.tracked, ...observed.owned, ...observed.hidden, ...committed])];
    for (const req of writePaths) {
      for (const occ of occupied) if (pathsOverlap(req, occ)) overlaps.push(Object.freeze({ lane: entry.branch, requested: req, occupied: occ }));
    }
  }
  return Object.freeze(overlaps);
}

export function suggestWriteScope({ root = process.cwd(), seedPaths, maxHops = 1, includeTests = true, impactClosure = null, protectedRef = 'refs/heads/main' }) {
  const repoRoot = resolve(root);
  const closure = discoverStaticImportClosure({ root: repoRoot, seedPaths, maxHops, includeTests, impactClosure });
  const writePaths = Object.freeze([...new Set([...closure.editCandidates, ...closure.affectedTests])].sort());
  const overlappingLanes = inspectActiveOverlaps(repoRoot, writePaths, protectedRef);
  const autonomy = classifyWriteSet(writePaths.map(p => ({ path: p, added: !closure.trackedSet.has(p) })));
  return Object.freeze({
    schema: WRITE_SCOPE_SUGGESTION_SCHEMA, authority: false, advisoryOnly: true, root: '.',
    source: closure.source, snapshotDigest: closure.snapshotDigest,
    editCandidates: closure.editCandidates, affectedTests: closure.affectedTests,
    writePaths, writeFlag: `--write=${writePaths.join(',')}`,
    disjointFromActiveWorktrees: overlappingLanes.length === 0, overlappingLanes,
    autonomyClass: Object.freeze({ class: autonomy.class, escalates: autonomy.escalates, escalatingPaths: autonomy.escalatingPaths }),
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const getOpt = prefix => args.find(a => a.startsWith(prefix))?.slice(prefix.length);
  const seeds = getOpt('--seed=')?.split(',').filter(Boolean);
  if (!seeds?.length) { process.stderr.write('usage: suggest-write-scope.mjs --seed=<path[,path...]> [--root=<dir>] [--max-hops=1] [--no-tests]\n'); process.exitCode = 1; }
  else {
    const report = suggestWriteScope({ root: getOpt('--root=') ?? process.cwd(), seedPaths: seeds, maxHops: Number(getOpt('--max-hops=') ?? 1), includeTests: !args.includes('--no-tests') });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  }
}
