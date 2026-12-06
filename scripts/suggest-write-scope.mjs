#!/usr/bin/env node
/**
 * Advisory, authority-free `--write` scope and multi-repo wave suggester.
 * Composes either precomputed `agentic-graph` `query-impact.mjs` output or
 * deterministic local static import/export edges + active worktree locks.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyWriteSet } from '../src/autonomy-class.mjs';
import { headSha, observeGitLines, worktreeCleanupRisks, worktrees } from '../src/git.mjs';
import { isLaneRef } from '../src/lane-id.mjs';
import { load as loadLaneRecords } from '../src/lane-records.mjs';
import { committedLanePaths, parseWritePaths, pathsOverlap } from '../src/worktree.mjs';
import { evaluateFleetAllocation } from '../bin/agentic-os-fleet.mjs';

export const WRITE_SCOPE_SUGGESTION_SCHEMA = 'agentic-os/write-scope-suggestion/v1';

const CODE_EXT_PATTERN = /\.(?:[cm]?[jt]sx?)$/u;
const TEST_FILE_PATTERN = /(?:^|\/)(?:__tests__|test)\/.*\.(?:test|spec)\.[cm]?[jt]sx?$/u;
const IMPORT_RE = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/gu;

function normalizeRel(filePath) {
  return filePath.replaceAll('\\', '/').replace(/^\.\//u, '');
}

function resolveRelativeImport(importerPath, specifier, trackedSet) {
  const base = normalize(join(dirname(importerPath), specifier)).replaceAll('\\', '/');
  const candidates = [
    base, `${base}.mjs`, `${base}.js`, `${base}.ts`, `${base}.tsx`, `${base}.cjs`,
    `${base}/index.mjs`, `${base}/index.js`, `${base}/index.ts`,
  ];
  if (/\.[cm]?js$/u.test(base)) {
    candidates.push(base.replace(/\.[cm]?js$/u, '.ts'), base.replace(/\.[cm]?js$/u, '.mts'));
  }
  return candidates.find((c) => trackedSet.has(c)) ?? null;
}

export function discoverStaticImportClosure({
  root, seedPaths, maxHops = 1, includeTests = true, impactClosure = null,
}) {
  const repoRoot = resolve(root);
  const seeds = parseWritePaths(Array.isArray(seedPaths) ? seedPaths.join(',') : String(seedPaths ?? ''));
  if (!Number.isInteger(maxHops) || maxHops < 0 || maxHops > 4) {
    throw new RangeError('maxHops must be an integer between 0 and 4');
  }
  if (impactClosure && typeof impactClosure === 'object') {
    const editCandidates = [...new Set([...seeds, ...(impactClosure.editCandidates ?? []).map(normalizeRel)])].sort();
    const affectedTests = includeTests
      ? [...new Set((impactClosure.affectedTests ?? []).map(normalizeRel))].sort() : [];
    return Object.freeze({
      source: 'agent-graph-impact-closure',
      snapshotDigest: impactClosure.snapshotDigest ?? null,
      editCandidates: Object.freeze(editCandidates),
      affectedTests: Object.freeze(affectedTests),
    });
  }
  const tracked = observeGitLines(['ls-files'], { cwd: repoRoot });
  const trackedSet = new Set(tracked);
  const codeFiles = tracked.filter((f) => CODE_EXT_PATTERN.test(f) && !f.startsWith('__tests__/fixtures/'));
  const reverseDeps = new Map();
  for (const file of codeFiles) {
    let source = '';
    try { source = readFileSync(join(repoRoot, file), 'utf8'); } catch { continue; }
    for (const match of source.matchAll(IMPORT_RE)) {
      const spec = match[1] ?? match[2];
      const resolved = spec ? resolveRelativeImport(file, spec, trackedSet) : null;
      if (!resolved) continue;
      let importers = reverseDeps.get(resolved);
      if (!importers) { importers = new Set(); reverseDeps.set(resolved, importers); }
      importers.add(file);
    }
  }

  const visitedCode = new Set(seeds);
  let frontier = [...seeds];
  for (let hop = 0; hop < maxHops && frontier.length > 0; hop += 1) {
    const next = [];
    for (const target of frontier) {
      for (const importer of reverseDeps.get(target) ?? []) {
        if (TEST_FILE_PATTERN.test(importer) || visitedCode.has(importer)) continue;
        visitedCode.add(importer);
        next.push(importer);
      }
    }
    frontier = next;
  }

  const affectedTests = new Set();
  if (includeTests) {
    for (const target of visitedCode) {
      for (const importer of reverseDeps.get(target) ?? []) {
        if (TEST_FILE_PATTERN.test(importer)) affectedTests.add(importer);
      }
    }
    const contractsPath = join(repoRoot, 'test/impact-contracts.json');
    if (existsSync(contractsPath)) {
      try {
        const contracts = JSON.parse(readFileSync(contractsPath, 'utf8'));
        for (const rule of contracts.rules ?? []) {
          const hit = (rule.inputs ?? []).some((inp) => {
            const clean = inp.replace(/\/$/u, '');
            return [...visitedCode].some((p) => pathsOverlap(p, clean));
          });
          if (hit) {
            for (const t of rule.tests ?? []) {
              const candidate = t.startsWith('__tests__/') ? t : `__tests__/${t}`;
              if (trackedSet.has(candidate)) affectedTests.add(candidate);
            }
          }
        }
      } catch { /* advisory fallback */ }
    }
  }

  return Object.freeze({
    source: 'local-static-import-scan',
    snapshotDigest: null,
    editCandidates: Object.freeze([...visitedCode].sort()),
    affectedTests: Object.freeze([...affectedTests].sort()),
  });
}

function inspectActiveOverlaps(repoRoot, writePaths, protectedRef = 'refs/heads/main') {
  const overlaps = [];
  let lanes = {};
  try { lanes = loadLaneRecords(repoRoot).lanes ?? {}; } catch { lanes = {}; }
  const protectedSha = headSha(protectedRef, repoRoot);
  for (const entry of worktrees(repoRoot)) {
    if (!isLaneRef(entry.branch)) continue;
    const record = lanes[entry.branch];
    const reserved = (record?.writePaths ?? []).flatMap((p) => parseWritePaths(p));
    let observed = { tracked: [], owned: [], hidden: [] };
    try { observed = worktreeCleanupRisks(entry.path, { includeIgnored: false }); } catch { /* unmounted */ }
    const committed = protectedSha
      ? committedLanePaths(`refs/heads/${entry.branch}`, protectedSha, repoRoot) : [];
    const occupied = [...new Set([...reserved, ...observed.tracked, ...observed.owned, ...observed.hidden, ...committed])];
    for (const req of writePaths) {
      for (const occ of occupied) {
        if (pathsOverlap(req, occ)) overlaps.push(Object.freeze({ lane: entry.branch, requested: req, occupied: occ }));
      }
    }
  }
  return Object.freeze(overlaps);
}

export function suggestWriteScope({
  root = process.cwd(), seedPaths, maxHops = 1, includeTests = true,
  impactClosure = null, protectedRef = 'refs/heads/main', allocationInput = null,
}) {
  const repoRoot = resolve(root);
  const closure = discoverStaticImportClosure({ root: repoRoot, seedPaths, maxHops, includeTests, impactClosure });
  const writePaths = Object.freeze([...new Set([...closure.editCandidates, ...closure.affectedTests])].sort());
  const overlappingLanes = inspectActiveOverlaps(repoRoot, writePaths, protectedRef);
  const autonomy = classifyWriteSet(writePaths);
  const fleetAllocation = allocationInput ? evaluateFleetAllocation(allocationInput) : null;
  return Object.freeze({
    schema: WRITE_SCOPE_SUGGESTION_SCHEMA,
    authority: false,
    advisoryOnly: true,
    root: relative(repoRoot, repoRoot) || '.',
    source: closure.source,
    snapshotDigest: closure.snapshotDigest,
    editCandidates: closure.editCandidates,
    affectedTests: closure.affectedTests,
    writePaths,
    writeFlag: `--write=${writePaths.join(',')}`,
    disjointFromActiveWorktrees: overlappingLanes.length === 0,
    overlappingLanes,
    autonomyClass: Object.freeze({
      class: autonomy.class,
      escalates: autonomy.escalates,
      escalatingPaths: autonomy.escalatingPaths,
    }),
    ...(fleetAllocation ? { fleetWaves: fleetAllocation.waves, fleetOk: fleetAllocation.ok } : {}),
  });
}

export function runSuggestWriteScopeCli(argv, io = console) {
  try {
    let root = process.cwd(), seeds = null, maxHops = 1, includeTests = true;
    for (const arg of argv) {
      if (arg.startsWith('--root=')) root = arg.slice(7);
      else if (arg.startsWith('--seed=')) seeds = arg.slice(7).split(',').filter(Boolean);
      else if (arg.startsWith('--max-hops=')) maxHops = Number(arg.slice(11));
      else if (arg === '--no-tests') includeTests = false;
      else throw new Error(`unknown option: ${arg}`);
    }
    if (!seeds || seeds.length === 0) throw new Error('usage: suggest-write-scope.mjs --seed=<path[,path...]> [--root=<dir>] [--max-hops=1] [--no-tests]');
    const report = suggestWriteScope({ root, seedPaths: seeds, maxHops, includeTests });
    io.log(JSON.stringify(report, null, 2));
    return report.disjointFromActiveWorktrees ? 0 : 2;
  } catch (error) {
    io.error(`suggest-write-scope: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runSuggestWriteScopeCli(process.argv.slice(2));
}
