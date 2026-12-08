#!/usr/bin/env node
/**
 * Always-loaded documentation budget in bytes, which track context cost.
 * A line-only cap hides oversized paragraphs; also bound line length for review.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TextDecoder } from 'node:util';
import { readBoundedFile } from '../src/catalog-input.mjs';
import { workflowMergeGroupChecks } from '../src/protected-workflows.mjs';
const HERE = fileURLToPath(new URL('.', import.meta.url));
export const ROOT = join(HERE, '..');

export const BUDGET = Object.freeze({
  agentsFileBytes: 4 * 1024,
  perDocBytes: 12 * 1024,
  alwaysLoadBytes: 36 * 1024,
  maxLineChars: 120,
});

export const RUNTIME_PROMPT_CONTRACT = Object.freeze({
  path: 'guides/SYSTEM-PROMPT-RUNTIME.md',
  exactBytes: 999,
  maxBytes: 1_000,
  sha256: '4fd309f6040766668494d38fd8f249a8e74325ad7ca4a2b0b4c38ba9b60873e8',
});

const EXPECTED_CI_BUDGETS_JOB = Object.freeze([
  '  budgets:',
  '    name: budgets',
  '    runs-on: ubuntu-latest',
  '    timeout-minutes: 5',
  '    steps:',
  '      - uses: actions/checkout@v4',
  '      - uses: actions/setup-node@v4',
  '        with:',
  '          node-version: 22',
  '      - run: npm run evals',
  '        working-directory: ${{ github.workspace }}',
  '',
]);

const RUNTIME_FRONTMATTER_CONTRACT = Object.freeze({
  schema: 'agentic-os/adlc-guidelines/v1',
  title: 'ADLC Runtime Rules',
  doc_type: 'guidelines',
  version: '1.4.8',
  owner: 'agentic-os',
  universal_scope: 'false',
  supersedes: 'agentic-sdlc',
  runtime_contract: 'enforced',
  runtime_evaluator: 'npm run evals',
  execution_policy: 'lean-time-bound-budget-driven-sprints',
  load_policy: 'lazy-beyond-always-load',
  integration_policy: 'minimal-diff-protected-merge',
  runtime_policy: 'fail-closed',
  lifecycle_status: 'active',
});

export function ciBudgetsJobIsExact(document) {
  if (typeof document !== 'string') return false;
  const contexts = workflowMergeGroupChecks(document);
  if (contexts.length !== 2 || contexts[0] !== 'test' || contexts[1] !== 'budgets') return false;
  const lines = document.split('\n');
  const jobMappings = lines.flatMap((line, index) => line === 'jobs:' ? [index] : []);
  const starts = lines.flatMap((line, index) => line === '  budgets:' ? [index] : []);
  if (jobMappings.length !== 1 || starts.length !== 1) return false;
  const jobs = jobMappings[0];
  const start = starts[0];
  const jobsEnd = lines.findIndex((line, index) => index > jobs
    && line.trim() !== '' && !/^\s*#/u.test(line) && !/^\s/u.test(line));
  if (start <= jobs || (jobsEnd >= 0 && start >= jobsEnd)) return false;
  const next = lines.findIndex((line, index) => index > start
    && /^  [A-Za-z0-9_-]+:$/u.test(line));
  const job = lines.slice(start, next < 0 ? lines.length : next);
  return job.length === EXPECTED_CI_BUDGETS_JOB.length
    && job.every((line, index) => line === EXPECTED_CI_BUDGETS_JOB[index]);
}

const contractFailure = (kind, path, measured, expected, hint) =>
  ({ kind, path, measured, expected, hint });

export function runtimeContractViolations(root = ROOT) {
  const found = [];
  let bytes;
  try {
    bytes = readBoundedFile(join(root, RUNTIME_PROMPT_CONTRACT.path),
      RUNTIME_PROMPT_CONTRACT.maxBytes + 1, 'runtime prompt');
  } catch {
    found.push(contractFailure('runtime-prompt-unreadable', RUNTIME_PROMPT_CONTRACT.path,
      'unreadable', 'bounded regular file', 'restore the exact pinned upstream prompt'));
  }
  if (bytes && bytes.byteLength !== RUNTIME_PROMPT_CONTRACT.exactBytes) found.push(contractFailure(
    'runtime-prompt-exact-bytes', RUNTIME_PROMPT_CONTRACT.path, bytes.byteLength,
    RUNTIME_PROMPT_CONTRACT.exactBytes, 'review and pin every prompt byte delta',
  ));
  if (bytes && bytes.byteLength > RUNTIME_PROMPT_CONTRACT.maxBytes) found.push(contractFailure(
    'runtime-prompt-byte-cap', RUNTIME_PROMPT_CONTRACT.path, bytes.byteLength,
    `<= ${RUNTIME_PROMPT_CONTRACT.maxBytes}`, 'replace lower-value text; never raise the cap under pressure',
  ));
  const sha256 = bytes ? createHash('sha256').update(bytes).digest('hex') : null;
  if (bytes && sha256 !== RUNTIME_PROMPT_CONTRACT.sha256) found.push(contractFailure(
    'runtime-prompt-digest', RUNTIME_PROMPT_CONTRACT.path, sha256,
    RUNTIME_PROMPT_CONTRACT.sha256, 'update the exact reviewed contract and its evaluator together',
  ));
  let prompt;
  try {
    if (bytes) prompt = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    found.push(contractFailure('runtime-prompt-utf8', RUNTIME_PROMPT_CONTRACT.path,
      'invalid', 'strict UTF-8', 'use exact UTF-8 source bytes'));
  }
  if (bytes?.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))) found.push(contractFailure(
    'runtime-prompt-bom', RUNTIME_PROMPT_CONTRACT.path, 'present', 'absent', 'remove the UTF-8 BOM',
  ));
  if (prompt !== undefined) {
    if (prompt.includes('\r')) found.push(contractFailure(
      'runtime-prompt-line-ending', RUNTIME_PROMPT_CONTRACT.path, 'CR present', 'LF only',
      'normalize the prompt to LF',
    ));
    if (!prompt.endsWith('\n')) found.push(contractFailure(
      'runtime-prompt-final-lf', RUNTIME_PROMPT_CONTRACT.path, 'absent', 'present',
      'terminate the prompt with one LF',
    ));
    const codePoints = [...prompt].length;
    if (codePoints > RUNTIME_PROMPT_CONTRACT.maxBytes) found.push(contractFailure(
      'runtime-prompt-code-points', RUNTIME_PROMPT_CONTRACT.path, codePoints,
      `<= ${RUNTIME_PROMPT_CONTRACT.maxBytes}`, 'code points are secondary; bytes remain primary',
    ));
    const longestLine = Math.max(...prompt.split('\n').map((line) => [...line].length));
    if (longestLine > BUDGET.maxLineChars) found.push(contractFailure(
      'runtime-prompt-line-length', RUNTIME_PROMPT_CONTRACT.path, longestLine,
      `<= ${BUDGET.maxLineChars}`, 'wrap the line for review readability',
    ));
  }
  let guideline = '';
  try {
    guideline = new TextDecoder('utf-8', { fatal: true }).decode(readBoundedFile(
      join(root, 'docs/adlc-runtime-rules.md'), BUDGET.perDocBytes, 'ADLC guideline'));
  } catch {
    found.push(contractFailure('runtime-guideline-unreadable', 'docs/adlc-runtime-rules.md',
      'unreadable', 'bounded regular UTF-8 file', 'restore the exact pinned upstream guideline'));
  }
  const frontmatter = guideline.match(/^---\n([\s\S]+?)\n---\n/u)?.[1] ?? '';
  const fields = new Map();
  let validFields = frontmatter !== '';
  for (const line of frontmatter.split('\n')) {
    const field = line.match(/^([a-z_]+): (\S(?:.*\S)?)$/u);
    if (!field || fields.has(field[1])) { validFields = false; continue; }
    fields.set(field[1], field[2]);
  }
  const bindings = Object.entries(RUNTIME_FRONTMATTER_CONTRACT);
  if (!validFields || fields.size !== bindings.length) found.push(contractFailure(
    'runtime-frontmatter-shape', 'docs/adlc-runtime-rules.md', fields.size,
    `${bindings.length} unique exact fields`, 'remove unknown, duplicate, or malformed frontmatter fields',
  ));
  const bindingKinds = Object.freeze({
    runtime_evaluator: 'runtime-evaluator-binding',
    execution_policy: 'runtime-execution-policy',
    load_policy: 'runtime-load-policy',
    integration_policy: 'runtime-integration-policy',
  });
  for (const [field, expected] of bindings) {
    if (fields.get(field) !== expected) found.push(contractFailure(
      bindingKinds[field] ?? 'runtime-frontmatter-binding', 'docs/adlc-runtime-rules.md',
      `${field}=${fields.get(field) ?? 'missing'}`, `${field}=${expected}`,
      'bind the real unique YAML field to the reviewed upstream runtime contract',
    ));
  }
  const evalRule = '- Root/upstream `npm run evals` runs continuously in CI; consumers reference, never copy.';
  if (!guideline.split('\n').includes(evalRule)) found.push(contractFailure(
    'runtime-evaluator-rule', 'docs/adlc-runtime-rules.md', 'missing active rule', evalRule,
    'keep one exact active routing rule outside comments',
  ));
  if (existsSync(join(root, '.git')) || existsSync(join(root, '.github'))) {
    let workflow = '';
    try {
      workflow = new TextDecoder('utf-8', { fatal: true }).decode(readBoundedFile(
        join(root, '.github/workflows/ci.yml'), 64 * 1024, 'root CI workflow'));
    } catch {
      found.push(contractFailure('runtime-ci-unreadable', '.github/workflows/ci.yml',
        'unreadable', 'bounded regular UTF-8 file', 'restore root-owned continuous evaluation'));
    }
    if (workflow && !ciBudgetsJobIsExact(workflow)) found.push(contractFailure(
      'runtime-ci-contract', '.github/workflows/ci.yml', 'drifted', 'exact root evaluation job',
      'run only the pinned upstream evaluator from the repository root',
    ));
  }
  return found;
}

export function alwaysLoadFiles(root = ROOT) {
  const files = [join(root, 'AGENTS.md')];
  const docs = join(root, 'docs');
  for (const name of readdirSync(docs).sort()) {
    if (name.endsWith('.md')) files.push(join(docs, name));
  }
  return files;
}

export function measure(root = ROOT) {
  const files = alwaysLoadFiles(root);
  const entries = files.map((file) => {
    const text = readFileSync(file, 'utf8');
    const lines = text.split('\n');
    let longest = 0;
    let longestLine = 0;
    lines.forEach((line, index) => {
      if (line.length > longest) {
        longest = line.length;
        longestLine = index + 1;
      }
    });
    return {
      path: relative(root, file),
      bytes: statSync(file).size,
      lines: lines.length,
      longest,
      longestLine,
    };
  });
  const total = entries.reduce((sum, entry) => sum + entry.bytes, 0);
  return { entries, total };
}

const formatBudgetBytes = (bytes) => bytes % 1024 === 0
  ? `${bytes / 1024} KB` : `${bytes.toLocaleString('en-US')} bytes`;

function markdownCells(line) {
  return line.startsWith('|') && line.endsWith('|')
    ? line.slice(1, -1).split('|').map((cell) => cell.trim()) : null;
}

export function documentationBudgetViolations(root = ROOT) {
  const path = 'docs/BUDGETS.md';
  let document;
  try {
    document = new TextDecoder('utf-8', { fatal: true }).decode(readBoundedFile(
      join(root, path), BUDGET.perDocBytes, 'budget documentation',
    ));
  } catch {
    return [contractFailure('budget-doc-unreadable', path, 'unreadable',
      'bounded regular UTF-8 file', 'restore the code-owned budget table')];
  }

  const sectionStart = document.indexOf('## Documentation budget\n');
  const sectionEnd = sectionStart < 0 ? -1 : document.indexOf('\n## ', sectionStart + 1);
  const section = sectionStart < 0 ? '' : document.slice(sectionStart,
    sectionEnd < 0 ? document.length : sectionEnd);
  const table = section.split('\n').map(markdownCells).filter((cells) => cells !== null);
  if (!table.some((cells) => cells[0] === 'Scope' && cells[1] === 'Cap')) return [contractFailure(
    'budget-doc-table', path, 'missing documentation budget table', 'Scope | Cap',
    'restore the code-owned budget table before changing its values',
  )];

  const expected = [
    ['`AGENTS.md`', formatBudgetBytes(BUDGET.agentsFileBytes)],
    ['Any single file in `docs/`', formatBudgetBytes(BUDGET.perDocBytes)],
    ['Always-load set (`AGENTS.md` + `docs/`)', formatBudgetBytes(BUDGET.alwaysLoadBytes)],
    ['Any authored line', `${BUDGET.maxLineChars.toLocaleString('en-US')} characters`],
    ['Universal runtime prompt', `${RUNTIME_PROMPT_CONTRACT.maxBytes.toLocaleString('en-US')} UTF-8 bytes`],
  ];
  const found = [];
  for (const [scope, cap] of expected) {
    const matches = table.filter((cells) => cells[0] === scope);
    if (matches.length !== 1) {
      found.push(contractFailure('budget-doc-row', path, `${scope} rows=${matches.length}`,
        `${scope} rows=1`, 'keep one documentation row for each code-owned budget'));
    } else if (matches[0][1] !== cap) {
      found.push(contractFailure('budget-doc-cap', path, `${scope}: ${matches[0][1]}`,
        `${scope}: ${cap}`, 'update the documented cap to match its code owner'));
    }
  }

  const explanation = section.match(/^([^\n]+?) \(~[^\n)]+ tokens\) bounds fixed session overhead/mu)?.[1];
  const expectedExplanation = formatBudgetBytes(BUDGET.alwaysLoadBytes);
  if (explanation !== expectedExplanation) found.push(contractFailure(
    'budget-doc-explanation-cap', path, explanation ?? 'missing', expectedExplanation,
    'keep the fixed-session explanation aligned with the always-load cap',
  ));
  return found;
}

export function violations(root = ROOT) {
  const { entries, total } = measure(root);
  const found = [...runtimeContractViolations(root), ...documentationBudgetViolations(root)];

  for (const entry of entries) {
    const cap = entry.path === 'AGENTS.md' ? BUDGET.agentsFileBytes : BUDGET.perDocBytes;
    if (entry.bytes > cap) {
      found.push({
        kind: 'file-bytes',
        path: entry.path,
        measured: entry.bytes,
        cap,
        hint: 'move on-demand detail into a document that loads only when needed',
      });
    }
    if (entry.longest > BUDGET.maxLineChars) {
      found.push({
        kind: 'line-length',
        path: `${entry.path}:${entry.longestLine}`,
        measured: entry.longest,
        cap: BUDGET.maxLineChars,
        hint: 'wrap the line; long lines are how a line budget gets gamed',
      });
    }
  }

  if (total > BUDGET.alwaysLoadBytes) {
    found.push({
      kind: 'always-load-total',
      path: 'AGENTS.md + docs/',
      measured: total,
      cap: BUDGET.alwaysLoadBytes,
      hint: 'delete guidance with no repeated-error evidence behind it',
    });
  }

  return { found, total, entries };
}

function report() {
  const { found, total, entries } = violations();
  const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

  for (const entry of entries) {
    const cap = entry.path === 'AGENTS.md' ? BUDGET.agentsFileBytes : BUDGET.perDocBytes;
    const mark = entry.bytes > cap || entry.longest > BUDGET.maxLineChars ? 'FAIL' : 'ok  ';
    process.stdout.write(
      `${mark} ${entry.path.padEnd(24)} ${kb(entry.bytes).padStart(9)} / ${kb(cap)}` +
        `  longest line ${String(entry.longest).padStart(3)}\n`,
    );
  }
  const totalMark = total > BUDGET.alwaysLoadBytes ? 'FAIL' : 'ok  ';
  process.stdout.write(
    `${totalMark} ${'always-load total'.padEnd(24)} ${kb(total).padStart(9)} / ` +
      `${kb(BUDGET.alwaysLoadBytes)}  (~${Math.round(total / 4)} tokens)\n`,
  );

  if (found.length === 0) return 0;
  process.stdout.write('\ndoc budget violations:\n');
  for (const item of found) {
    const relation = Object.hasOwn(item, 'expected')
      ? `; expected ${item.expected}` : ` > ${item.cap}`;
    process.stdout.write(`  ${item.kind}: ${item.path} = ${item.measured}${relation}\n`);
    process.stdout.write(`    ${item.hint}\n`);
  }
  process.stdout.write('\nRaising a cap requires a written reason in the same commit.\n');
  return 1;
}

if (process.argv[1]
  && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  process.exit(report());
}
