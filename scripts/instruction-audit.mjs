#!/usr/bin/env node
/** Inventory tracked instructions and replay their audit evidence offline. */
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TextDecoder } from 'node:util';
import { alwaysLoadFiles, RUNTIME_PROMPT_CONTRACT } from '../bin/agentic-os-doc-budget.mjs';
import { hash, LIMITS, readGit, readRegular, safePath, snapshotReader } from '../bin/agentic-os-test-inputs.mjs';
import { executeCommand, lockReceipts, previousCheck, receiptDirectory, writeCheck, writeReceipt }
  from '../bin/agentic-os-test-receipt.mjs';
import { currentBranch } from '../src/git.mjs';
import { load as loadLanes } from '../src/lane-records.mjs';
import { assertDisjointReservation } from '../src/worktree.mjs';
import { isBoundLane } from '../src/guard-main.mjs';

export const INVENTORY_SCHEMA = 'agentic-os/instruction-inventory/v1';
export const CLASSIFICATION_NOTE = 'Claim classes are heuristic; read the source text at each path and line.';
const MARKDOWN = /\.(?:md|mdx|mdc)$/iu;
const RULE_PATH = /(?:^|\/)(?:AGENTS\.md|[^/]*(?:rules?|policy|workflow|contract|prompt)[^/]*\.(?:md|mdx|mdc))$/iu;
const SPEC_PATH = /(?:^|\/)[^/]*(?:architecture|spec|prd|tad|adr|mvp|gtm)[^/]*\.(?:md|mdx|mdc)$/iu;
const TYPE_CLAIM = /\b(?:api|interface|type|schema|field|property|argument|parameter|return type)\b|\b(?:Record|Result|Promise|Map|Set|Array)<[^>]+>/iu;
const ACTION_CLAIM = /^(?:please\s+)?(?:always|never|must\b|should\b|shall\b|do not\b|don't\b|use\b|run\b|read\b|write\b|keep\b|add\b|remove\b|avoid\b|prefer\b|choose\b|ensure\b|verify\b|check\b|test\b|validate\b|preserve\b|return\b|include\b|exclude\b|load\b|call\b|fix\b|ask\b|stop\b|fail\b|provide\b|document\b|report\b|batch\b|reuse\b|delete\b|replace\b|install\b|pin\b|declare\b|measure\b|confirm\b)/iu;
const MODAL_CLAIM = /\b(?:must|must not|should|should not|shall|shall not|required|forbidden|never|always|requires?)\b/iu;
const ENFORCEMENT_SIGNAL = /\b(?:npm\s+(?:run|test|exec)|node\s+(?:--test|scripts?\/)|git\s+(?:status|diff|check|rev-parse|ls-files)|(?:\d+)\s*(?:bytes?|kb|mb|lines?|tokens?|minutes?|seconds?|hours?|modules?|files?|\bl\b)|exact(?:ly)?\s+(?:\d+|bytes?|sha|digest|path|file)|(?:file|path|schema|frontmatter|line|byte|size|budget|limit|cap|test|lint|check|validation|regex)|unvalidated\s+input)\b/iu;
const INLINE_CODE = /`[^`]+`/u;

export function parseOptions(args, cwd = process.cwd()) {
  let root = resolve(cwd);
  let seenRoot = false;
  let compact = false;
  for (const arg of args) {
    if (arg === '--compact') {
      if (compact) throw new Error('duplicate --compact option');
      compact = true;
      continue;
    }
    if (!arg.startsWith('--root=')) throw new Error(`unknown option: ${arg}`);
    if (seenRoot) throw new Error('duplicate --root option');
    seenRoot = true;
    const value = arg.slice('--root='.length);
    if (!value || !isAbsolute(value)) throw new Error('--root must be an absolute path');
    root = resolve(value);
  }
  return { root, compact };
}

export function parseRootArgs(args, cwd = process.cwd()) {
  return parseOptions(args, cwd).root;
}

function trackedMarkdown(root) {
  let output;
  try {
    output = execFileSync('git', ['ls-files', '-z'], { cwd: root, maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (error) {
    throw new Error(`cannot list tracked files with git ls-files: ${error.message}`);
  }
  return output.toString('utf8').split('\0').filter((path) => MARKDOWN.test(path)).sort(comparePaths);
}

function comparePaths(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function classifyFamily(path) {
  const normalized = path.replaceAll('\\', '/');
  if (/(?:^|\/)skills\//iu.test(normalized)) return 'skill';
  if (normalized.startsWith('.cursor/rules/') || /\/.cursor\/rules\//iu.test(normalized)
    || RULE_PATH.test(normalized) || /\.mdc$/iu.test(normalized)) return 'rule';
  if (SPEC_PATH.test(normalized)) return 'architecture/spec';
  return 'other';
}

function isFrontmatter(lines, index) {
  return index === 0 && lines[0]?.replace(/\r$/u, '').trim() === '---';
}

function isFenceStart(line) {
  return line.match(/^ {0,3}(`{3,}|~{3,})/u)?.[1] ?? null;
}

function closesFence(line, marker) {
  const char = marker[0];
  const run = char === '`' ? /`+/u : /~+/u;
  const match = line.match(/^ {0,3}(`+|~+)\s*$/u)?.[1];
  return Boolean(match && match[0] === char && match.length >= marker.length && run.test(match));
}

function claimText(line) {
  return line.trim().replace(/^(?:[-*+]\s+|\d+[.)]\s+)/u, '').trim();
}

export function classifyClaim(text) {
  if (TYPE_CLAIM.test(text) || INLINE_CODE.test(text) && /\b(?:is|accepts?|returns?|exposes?|has|uses?)\b/iu.test(text))
    return 'restates-code-or-types';
  if (ENFORCEMENT_SIGNAL.test(text) || MODAL_CLAIM.test(text))
    return 'mechanically-enforceable';
  return 'irreducible-judgment';
}

function actionable(line) {
  const text = claimText(line);
  return Boolean(text) && (TYPE_CLAIM.test(text) || ACTION_CLAIM.test(text) || MODAL_CLAIM.test(text));
}

export function extractClaims(source) {
  const lines = source.split('\n');
  const claims = [];
  let index = 0;
  if (isFrontmatter(lines, 0)) {
    index = 1;
    while (index < lines.length && lines[index].replace(/\r$/u, '').trim() !== '---') index += 1;
    if (index < lines.length) index += 1;
  }
  let fence = null;
  for (; index < lines.length; index += 1) {
    const raw = lines[index].replace(/\r$/u, '');
    if (fence) {
      if (closesFence(raw, fence)) fence = null;
      continue;
    }
    const start = isFenceStart(raw);
    if (start) { fence = start; continue; }
    if (/^\s*#{1,6}\s/u.test(raw) || !actionable(raw)) continue;
    const text = raw;
    claims.push({ line: index + 1, text, class: classifyClaim(claimText(raw)) });
  }
  return claims;
}

function readMarkdown(root, path) {
  const fullPath = join(root, path);
  if (!lstatSync(fullPath).isFile()) throw new Error(`tracked Markdown path is not a regular file: ${path}`);
  const bytes = readFileSync(fullPath);
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new Error(`tracked Markdown file is not valid UTF-8: ${path}`); }
  return { bytes: bytes.byteLength, text };
}

export function buildInventory(root = process.cwd()) {
  const resolvedRoot = resolve(root);
  const files = trackedMarkdown(resolvedRoot).map((path) => {
    const { bytes, text } = readMarkdown(resolvedRoot, path);
    return { path, bytes, family: classifyFamily(path), claims: extractClaims(text) };
  });
  return { schema: INVENTORY_SCHEMA, claim_text: CLASSIFICATION_NOTE, files };
}

export function compactInventory(inventory) {
  return {
    schema: inventory.schema,
    claim_text: CLASSIFICATION_NOTE,
    files: inventory.files.map(({ path, bytes, family, claims }) => ({
      path, bytes, family, claims: claims.map(({ line, class: category }) => [line, category]),
    })),
  };
}

const AUDIT_LOG = 'audit/instruction-audit.jsonl';
const REVISION = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
const DIGEST = /^[0-9a-f]{64}$/u;
const TASK_ID = /^[a-z0-9][a-z0-9-]{0,63}$/u;
const TOKEN_CAP = 13194;
const PLACEMENT = '__tests__/worktree-inventory.test.mjs';
const TASK_BOUNDS = Object.freeze({ attempts: 2, milliseconds: 1_800_000, turnsPerAttempt: 30,
  tokens: 300_000, spendUsd: 0 });

function requireAudit(ok, message) {
  if (!ok) throw Error('instruction audit: ' + message);
}

// Lossless offline lexical measure, separate from model usage or cash cost.
export function instructionBudget(root) {
  root = realpathSync(root);
  const paths = [...alwaysLoadFiles(root).map(file => relative(root, file).split(sep).join('/')), RUNTIME_PROMPT_CONTRACT.path];
  const files = paths.map(path => {
    const { text, digest } = readRegular(root, path);
    requireAudit(hash(text) === digest, `${path}: use canonical UTF-8 without a BOM`);
    return { path, bytes: Buffer.byteLength(text), tokens: text.match(/[a-zA-Z0-9_]+|[ \t]+|[^]/gu)?.length ?? 0 };
  });
  const total = field => files.reduce((sum, file) => sum + file[field], 0);
  return { tokenizer: 'agentic-os/lexical/v1', files, bytes: total('bytes'), tokens: total('tokens'), cap: TOKEN_CAP };
}

function readClaim(row) {
  const locator = row?.['path:line'] ?? row?.path;
  const match = typeof locator === 'string' && locator.match(/^([a-zA-Z0-9_./-]+):([1-9]\d{0,5})(?:-([1-9]\d{0,5}))?$/u);
  requireAudit(match && MARKDOWN.test(match[1]) && typeof row.sha256 === 'string' && DIGEST.test(row.sha256),
    `${AUDIT_LOG}: require a Markdown path, inclusive line range and SHA-256`);
  const first = Number(match[2]), last = Number(match[3] ?? match[2]);
  requireAudit(last >= first, `${locator}: correct the line range`);
  return { locator, path: safePath(match[1]), first, last, expected: row.sha256 };
}

// Keep line endings (including CRLF) and reject ambiguous repeated text.
function fingerprint(text, { first, last }) {
  const lines = text.match(/[^\n]*\n|[^\n]+$/gu) ?? [];
  if (last > lines.length) return { digest: null, unique: false };
  const block = lines.slice(first - 1, last).join('');
  const framed = '\n' + text, needle = '\n' + block;
  return { digest: hash(block), unique: framed.indexOf(needle) === framed.lastIndexOf(needle) };
}

function committedText(root, revision, path) {
  requireAudit(typeof revision === 'string' && REVISION.test(revision)
    && readGit(root, ['cat-file', '-t', revision]).trim() === 'commit', 'supply an exact local commit ID');
  const entry = readGit(root, ['ls-tree', '-z', revision, '--', `:(literal)${path}`]);
  const oid = entry.match(/^100(?:644|755) blob ([a-f0-9]+)\t/u)?.[1];
  requireAudit(oid && Number(readGit(root, ['cat-file', '-s', oid])) <= LIMITS.fileBytes,
    `${revision}:${path}: restore the bounded regular source or review it manually`);
  const bytes = readGit(root, ['cat-file', 'blob', oid], { binary: true });
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}

export function replayInstruction(root, line, source, candidate) {
  requireAudit(Number.isSafeInteger(line) && line > 0, 'choose a positive audit row');
  const at = revision => committedText(root, revision, AUDIT_LOG).split('\n')[line - 1];
  const raw = at(source);
  requireAudit(raw && raw === at(candidate), `${AUDIT_LOG}:${line}: missing or changed row, review the log`);
  const row = JSON.parse(raw), claim = readClaim(row);
  const reviewed = row.sourceRevision ?? source;
  const original = fingerprint(committedText(root, reviewed, claim.path), claim);
  requireAudit(original.unique && original.digest === claim.expected,
    `${claim.locator}: original digest unproven, locate the exact reviewed revision`);
  const current = reviewed === candidate ? original : fingerprint(committedText(root, candidate, claim.path), claim);
  const matches = current.unique && current.digest === claim.expected;
  return { line, source, reviewed, candidate, locator: claim.locator, expected: claim.expected, actual: current.digest,
    status: matches ? 'matched' : 'reopen', authority: false, verified: false,
    receipt_id: row.receipt_id ?? null, next: matches ? 'Check the task receipt and independent result.'
      : `${claim.locator}: review changed, missing or ambiguous text before reuse.` };
}

function pilotRow(root, id) {
  requireAudit(typeof id === 'string' && TASK_ID.test(id), 'supply a valid receipt_id');
  const rows = readRegular(root, AUDIT_LOG).text.trimEnd().split('\n').map(line => JSON.parse(line));
  const matches = rows.filter(row => row.receipt_id === id);
  requireAudit(matches.length === 1, `${AUDIT_LOG}: expected exactly one row for ${id}`);
  const [row] = matches;
  requireAudit(row.verdict === 'ENFORCE' && row.validation === PLACEMENT && typeof row.sourceRevision === 'string'
    && REVISION.test(row.sourceRevision), `${AUDIT_LOG}: pin the reviewed placement rule and its check`);
  return row;
}

export function checkInstruction(root, id) {
  root = realpathSync(root);
  const row = pilotRow(root, id), claim = readClaim(row);
  requireAudit(claim.path === 'docs/START-WORKFLOW.md', 'placement check only covers docs/START-WORKFLOW.md');
  const file = readRegular(root, claim.path), current = fingerprint(file.text, claim);
  requireAudit(hash(file.text) === file.digest && current.unique && current.digest === claim.expected,
    `${claim.locator}: instruction changed or ambiguous, re-evaluate the rule and append new evidence`);
  const { tokenizer, bytes, tokens, cap } = instructionBudget(root);
  requireAudit(tokens <= cap, `AGENTS.md + docs/ + runtime prompt: ${tokens} > ${cap} tokens, reduce instructions or load detail on demand`);
  return { id, locator: claim.locator, sha256: current.digest, tokenizer, bytes, tokens, cap };
}

// Admission is local to one already reserved lane. The task cannot choose an executable.
export function validateAuditTask(task, paths) {
  const { id, repository, base, accept, scope, check, bounds } = task;
  requireAudit(typeof id === 'string' && TASK_ID.test(id) && typeof repository === 'string' && repository.trim()
    && typeof base === 'string' && REVISION.test(base) && typeof accept === 'string' && accept.trim()
    && check === PLACEMENT && Array.isArray(scope) && scope.length && scope.every(path => safePath(path))
    && Object.entries(TASK_BOUNDS).every(([key, limit]) => bounds?.[key] === limit),
    'bind id, repository, base, acceptance, exact check, write scope and limits before checking');
  for (const file of paths) {
    requireAudit(scope.some(path => file === path || file.startsWith(path + '/')),
      `${file}: outside task scope, preserve the change and request explicit readmission`);
  }
}

function admit(root, id, observe) {
  const ref = currentBranch(root);
  requireAudit(isBoundLane(ref, root), 'run from the registered START lane');
  const records = loadLanes(root).lanes, lane = records[ref], row = pilotRow(root, id);
  requireAudit(['active', 'published'].includes(lane?.state) && lane.worktree === root
    && lane.baseSha === row.sourceRevision, 'stale or missing lane, recheck the protected base and reservation');
  assertDisjointReservation({ cwd: root, ref, records, protectedRef: lane.base, writePaths: lane.writePaths });
  const { identity, changed, before, after } = observe ? observe(lane.base) : snapshotReader({ root, base: lane.base })();
  const profile = JSON.parse(before.get('.agentic-os.json').text);
  requireAudit(lane.base === profile.canonical.remoteRef, 'restore the original protected ref');
  const task = { id, repository: profile.repository, base: lane.baseSha, accept: row.evidence,
    scope: lane.writePaths, check: row.validation, bounds: TASK_BOUNDS };
  requireAudit(identity.baseRevision === task.base && identity.requestedBase === task.base,
    'protected base moved, refresh the lane and review the change');
  requireAudit(before.has(task.check) && before.get(task.check).digest === after.get(task.check)?.digest,
    `${task.check}: missing or edited check, require both definitions and independent review`);
  const staged = readGit(root, ['diff', '--cached', '--no-renames', '--name-only', '-z', 'HEAD']).split('\0').filter(Boolean);
  validateAuditTask(task, [...changed, ...staged]);
  const rule = checkInstruction(root, id), claim = readClaim(row), source = before.get(claim.path);
  const original = source && fingerprint(source.text, claim);
  requireAudit(original?.unique && original.digest === rule.sha256 && hash(source.text) === source.digest,
    `${rule.locator}: original text differs from the pinned source, review it before checking`);
  return { task, rule, ref, identity, changed, staged, checkDigest: before.get(task.check).digest };
}

// Same named probe locally and in CI. A skipped, empty or partial TAP run cannot verify the rule.
const placementArgs = ['--test', '--test-reporter=tap',
  '--test-name-pattern=one registry parent|Desktop runtime|linked worktrees resolve', PLACEMENT];
export async function placementProbe(root, timeoutMs) {
  const result = await executeCommand(root, process.execPath, placementArgs, { timeoutMs: Math.min(timeoutMs, 30_000) });
  const { tests, pass, fail, cancelled, skipped, todo } = result.counts;
  if (result.exitCode === 0 && !result.reason &&
      (tests !== 3 || pass !== tests || [fail, cancelled, skipped, todo].some(n => n !== 0)))
    result.reason = 'incomplete-placement-tests';
  return result;
}

const digestOf = value => hash(JSON.stringify(value));

function candidate(root, id, observe) {
  const { task, identity, ref, changed, rule, staged, checkDigest } = admit(root, id, observe);
  requireAudit(identity.committedSourceDigest === identity.sourceDigest && staged.length === 0,
    'check the reserved diff first, then commit it before capturing the candidate');
  requireAudit(readGit(root, ['log', '-1', '--format=%(trailers:key=Task,valueonly)']).trim() === id,
    `bind the candidate commit to Task: ${id}`);
  return { task, ref, candidate: identity.headRevision, tree: identity.headTree, rule, changed,
    checkDigest, inputs: digestOf(identity), executor: { name: 'node', version: identity.node } };
}

function loadTask(directory, file) {
  let bytes;
  try { bytes = readRegular(directory, file, LIMITS.receiptBytes).text; }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const { record, digest } = JSON.parse(bytes);
  requireAudit(record?.schema === 'agentic-os/instruction-check/v1' && record.authority === false
    && Array.isArray(record.attempts) && record.attempts.length > 0 && digestOf(record) === digest,
    'altered task receipt, restore the original private evidence');
  return record;
}

function checkBinding(task, attempt, number) {
  return { id: `placement-${task.id}-${number}`, name: task.check, command: process.execPath,
    args: placementArgs, fingerprint: digestOf({ task, candidate: attempt.candidate, inputs: attempt.inputs, number }) };
}

function inspectAttempt(directory, task, attempt, number) {
  requireAudit(attempt.status !== 'running', 'unknown check outcome, inspect retained evidence before recovery');
  requireAudit(Number.isFinite(attempt.elapsedMs) && attempt.elapsedMs >= 0, 'missing usage, stop retries');
  if (attempt.status === 'blocked') return;
  const check = checkBinding(task, attempt, number);
  const stored = previousCheck(directory, check, Date.now(), { allowFailure: true });
  requireAudit(stored && attempt.check === check.id && stored.result.elapsedMs === attempt.elapsedMs
    && stored.fingerprint === check.fingerprint && digestOf(stored) === attempt.checkDigest
    && (stored.outcome === 'passed' ? 'verified' : 'failed') === attempt.status,
    'missing, expired or altered check evidence, inspect the original receipt and log');
}

// Keep the task link beside native test receipts. A digest detects drift and grants no authority.
export async function auditTask(root, id, mode) {
  requireAudit(['verify', 'review', 'retry'].includes(mode) && typeof id === 'string' && TASK_ID.test(id),
    'choose verify, review or retry with one receipt_id');
  root = realpathSync(root);
  const directory = receiptDirectory(root), file = `instruction-${id}.json`;
  const release = lockReceipts(directory, `command-${hash(file)}`);
  try {
    const previous = loadTask(directory, file);
    if (!previous) requireAudit(mode === 'verify', 'missing task receipt, withhold handoff');
    let reader;
    const observe = base => (reader ??= snapshotReader({ root, base }))();
    const current = candidate(root, id, observe);
    const { task, candidate: head, inputs } = current;
    const attempts = previous?.attempts ?? [], last = attempts.at(-1);
    if (previous) {
      requireAudit(attempts.length <= task.bounds.attempts && last.candidate === previous.subject.candidate
        && last.inputs === previous.subject.inputs, 'attempt binding mismatch, withhold handoff');
      requireAudit(digestOf(previous.subject.task) === digestOf(task), 'task binding changed, inspect the original receipt');
      attempts.forEach((entry, index) => inspectAttempt(directory, task, entry, index + 1));
      if (mode !== 'retry') {
        requireAudit(digestOf(previous.subject) === digestOf(current), 'stale candidate or inputs, withhold handoff');
        return previous;
      }
      requireAudit(last.status === 'failed', 'retry only a confirmed failed check');
    }
    const remaining = task.bounds.milliseconds - attempts.reduce((sum, entry) => sum + entry.elapsedMs, 0);
    requireAudit(attempts.length < task.bounds.attempts && remaining > 0, 'task bound exhausted, stop attempts');
    const attempt = { candidate: head, inputs, status: 'running', startedAt: Date.now(), elapsedMs: null,
      modelTurns: 0, tokens: null, estimatedCostUsd: null, actualCostUsd: null };
    attempts.push(attempt);
    const check = checkBinding(task, attempt, attempts.length);
    for (const ext of ['json', 'log']) {
      try { lstatSync(join(directory, check.id + '.' + ext)); }
      catch (error) { if (error.code === 'ENOENT') continue; throw error; }
      throw Error('instruction audit: orphaned check evidence, restore the task receipt before retrying');
    }
    const save = () => {
      const record = { schema: 'agentic-os/instruction-check/v1', authority: false, subject: current, attempts };
      writeReceipt(directory, file, { record, digest: digestOf(record) });
      return record;
    };
    save();
    try {
      const result = await placementProbe(root, remaining);
      const stored = writeCheck(directory, check, result);
      attempt.checkDigest = digestOf(stored);
      attempt.check = check.id;
      attempt.elapsedMs = result.elapsedMs;
      requireAudit(digestOf(current) === digestOf(candidate(root, id, observe)),
        'candidate drift during placement check, preserve the work and stop');
      attempt.status = stored.outcome === 'passed' ? 'verified' : 'failed';
      inspectAttempt(directory, task, attempt, attempts.length);
    } catch (error) {
      attempt.status = 'blocked';
      attempt.elapsedMs ??= Math.max(0, Date.now() - attempt.startedAt);
      save();
      throw error;
    }
    return save();
  } finally { release(); }
}

function auditMode(args, cwd) {
  const fields = new Map();
  for (const arg of args) {
    const m = arg.match(/^--(tokens|replay|source|candidate|root)(?:=(.+))?$/u);
    requireAudit(m && !fields.has(m[1]) && (m[1] === 'tokens') === (m[2] === undefined),
      `unknown or duplicate option: ${arg}`);
    fields.set(m[1], m[2]);
  }
  const root = parseRootArgs(fields.has('root') ? [`--root=${fields.get('root')}`] : [], cwd);
  fields.delete('root');
  if (fields.size === 1 && fields.has('tokens')) return instructionBudget(root);
  requireAudit(fields.size === 3 && /^[1-9]\d{0,5}$/u.test(fields.get('replay')),
    'use --replay=<row> --source=<commit> --candidate=<commit>');
  return replayInstruction(root, Number(fields.get('replay')), fields.get('source'), fields.get('candidate'));
}

export function main(args = process.argv.slice(2), cwd = process.cwd()) {
  if (args.length === 1 && args[0].startsWith('--admit=')) {
    const { task, rule, changed } = admit(realpathSync(cwd), args[0].slice(8));
    process.stdout.write(JSON.stringify({ task, rule, changed, authority: false }) + '\n');
    return 0;
  }
  if (args.some(arg => arg === '--tokens' || arg.startsWith('--replay='))) {
    const report = auditMode(args, cwd);
    process.stdout.write(JSON.stringify(report) + '\n');
    if (report.tokens > report.cap) throw Error('instruction audit: token cap exceeded, reduce always-loaded guidance');
    return report.status === 'reopen' ? 1 : 0;
  }
  const options = parseOptions(args, cwd);
  const inventory = buildInventory(options.root);
  process.stdout.write(`${JSON.stringify(options.compact ? compactInventory(inventory) : inventory)}\n`);
  return 0;
}

const invokedPath = process.argv[1] && resolve(process.argv[1]);
if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href) {
  try {
    const operation = process.argv.length === 3 && process.argv[2].match(/^--(verify|review|retry)=([a-z0-9-]+)$/u);
    if (operation) {
      const record = await auditTask(process.cwd(), operation[2], operation[1]);
      process.stdout.write(JSON.stringify(record) + '\n');
      process.exitCode = record.attempts.at(-1).status === 'verified' ? 0 : 1;
    } else process.exitCode = main();
  }
  catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
