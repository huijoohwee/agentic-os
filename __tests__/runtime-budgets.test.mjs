import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { TextDecoder } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
  BUDGET as DOC_BUDGET,
  RUNTIME_PROMPT_CONTRACT,
  alwaysLoadFiles,
  ciBudgetsJobIsExact,
  documentationBudgetViolations,
  documentedLimitViolations,
  runtimeContractViolations,
  violations as docViolations,
} from '../bin/agentic-os-doc-budget.mjs';
import { hash, readRegular } from '../bin/agentic-os-test-inputs.mjs';
import {
  BUDGET as MODULE_BUDGET,
  FORBIDDEN_SUFFIXES,
  violations as moduleViolations,
} from '../bin/agentic-os-module-budget.mjs';
import { workflowMergeGroupChecks } from '../src/queue.mjs';
import { cmdHelp, validateCommandArguments } from '../bin/agentic-os-argv.mjs';
import { buildInventory, classifyClaim, compactInventory, extractClaims, parseRootArgs }
  from '../scripts/instruction-audit.mjs';

test('default help stays short and advanced help remains available on demand', () => {
  assert.equal(validateCommandArguments('help', []), null);
  assert.equal(validateCommandArguments('help', ['--advanced']), null);
  assert.match(validateCommandArguments('help', ['--cleanup']) ?? '', /unknown/u);
  assert.equal(validateCommandArguments('release-common', ['help']), null);
  assert.equal(validateCommandArguments('release-common', ['help', '--advanced']), null);
  assert.match(validateCommandArguments('release-common', ['help', '--cleanup']) ?? '', /unknown/u);

  const originalWrite = process.stdout.write;
  let output = '';
  process.stdout.write = (chunk) => { output += String(chunk); return true; };
  try {
    assert.equal(cmdHelp(), 0);
    assert.match(output, /Default source path/u);
    assert.match(output, /help --advanced/u);
    assert.doesNotMatch(output, /Underlying primitives and diagnostics/u);
    output = '';
    assert.equal(cmdHelp({ advanced: true }), 0);
    assert.match(output, /Underlying primitives and diagnostics/u);
    assert.match(output, /npm run lane --/u);
    assert.match(output, /npm run land --/u);
    assert.doesNotMatch(output, /release:common -- start/u);
  } finally {
    process.stdout.write = originalWrite;
  }
});

test('this repository is inside its own documentation budget', (t) => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const { found, total } = docViolations();
  assert.deepEqual(found, [], `doc budget violations: ${JSON.stringify(found, null, 2)}`);
  assert.equal(total, 35881, 'update this exact cost to expose every always-load byte delta');
  assert.ok(total <= DOC_BUDGET.alwaysLoadBytes);
  assert.equal(alwaysLoadFiles(root).includes(join(root, 'guides/AUTONOMOUS-GOAL-PURSUIT.md')), false);
  const fixture = mkdtempSync(join(tmpdir(), 'agentic-os-lazy-load-'));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  cpSync(join(root, 'AGENTS.md'), join(fixture, 'AGENTS.md'));
  for (const directory of ['docs', 'guides']) cpSync(join(root, directory), join(fixture, directory),
    { recursive: true });
  cpSync(join(root, 'guides/AUTONOMOUS-GOAL-PURSUIT.md'),
    join(fixture, 'docs/AUTONOMOUS-GOAL-PURSUIT.md'));
  assert.ok(docViolations(fixture).found.some((item) => item.kind === 'always-load-total'));
  const guidePath = join(fixture, 'guides/FRONTMATTER.md');
  writeFileSync(guidePath, readFileSync(guidePath, 'utf8').replace('4,096 nodes', '4,097 nodes'));
  assert.ok(docViolations(fixture).found.some((item) => item.kind === 'documented-limit-drift'));
});

test('the reviewed instruction corpus rejects file drift and a same-byte token excess', t => {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const baseline = JSON.parse(readRegular(root, 'audit/INSTRUCTION-CORPUS-BASELINE.json').text);
  assert.equal(baseline.tokenizer, 'agentic-os/lexical/v1');
  assert.equal(baseline.tokens, 13202, 'review the corpus before changing its lexical cap');
  const sum = key => baseline.files.reduce((total, file) => total + file[key], 0);
  assert.equal(sum('bytes'), baseline.bytes);
  assert.equal(sum('tokens'), baseline.tokens);

  function checkCorpus(dir) {
    const paths = alwaysLoadFiles(dir).map(file => relative(dir, file).split(sep).join('/'));
    paths.push(RUNTIME_PROMPT_CONTRACT.path);
    assert.deepEqual(paths, baseline.files.map(file => file.path),
      'instruction files changed, restore the reviewed set or review the new baseline');
    let total = 0;
    const growth = [];
    for (const { path, tokens } of baseline.files) {
      const file = readRegular(dir, path);
      assert.equal(hash(file.text), file.digest, `${path}: use UTF-8 without a BOM`);
      // Independent lexical/v1 control. Collapse each run before counting Unicode code points.
      const count = [...file.text.replace(/[A-Za-z0-9_]+|[ \t]+/gu, 'x')].length;
      if (count > tokens) growth.push(`${path} (+${count - tokens})`);
      total += count;
    }
    assert.ok(total <= baseline.tokens,
      `${growth.join(', ')}: ${total} > ${baseline.tokens} tokens, move detail to on-demand guidance`);
    return total;
  }
  checkCorpus(root);
  const dir = mkdtempSync(join(tmpdir(), 'instruction-corpus-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const { path, tokens } of baseline.files) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    // One word, one horizontal space run, one astral character, punctuation and a final word.
    writeFileSync(join(dir, path), 'Az_0 \t🧪' + '!'.repeat(tokens - 4) + 'OS');
  }
  assert.equal(checkCorpus(dir), baseline.tokens);
  const agents = join(dir, 'AGENTS.md'), text = readFileSync(agents, 'utf8');
  writeFileSync(agents, text.slice(0, -2) + 'X!');
  assert.equal(readFileSync(agents).length, Buffer.byteLength(text));
  assert.throws(() => checkCorpus(dir), /AGENTS\.md.*13203 > 13202.*on-demand/u);
  writeFileSync(agents, text);
  writeFileSync(join(dir, 'docs/Extra.md'), '');
  assert.throws(() => checkCorpus(dir), /instruction files changed.*restore/u);
});

test('documented budget caps are read from code and a stale table row fails with its fix', (t) => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const fixture = mkdtempSync(join(tmpdir(), 'agentic-os-budget-table-'));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  mkdirSync(join(fixture, 'docs'));
  const file = join(fixture, 'docs/BUDGETS.md'), text = readFileSync(join(root, 'docs/BUDGETS.md'), 'utf8');
  writeFileSync(file, text);
  assert.deepEqual(documentationBudgetViolations(fixture), []);
  const row = (scope, cap) => `| ${scope} | ${cap} |`;
  for (const [scope, cap, stale] of [
    ['Any single file in `docs/`', `${DOC_BUDGET.perDocBytes / 1024} KB`, '13 KB'],
    ['Any authored line', `${DOC_BUDGET.maxLineChars} characters`, '121 characters'],
    ['Modules in `src/`', String(MODULE_BUDGET.modules), '55'],
    ['Authored lines in `bin/`', MODULE_BUDGET.binLines.toLocaleString('en-US'), '25,999'],
    ['Authored lines in `runtime/`', MODULE_BUDGET.runtimeLines.toLocaleString('en-US'), '23,390'],
    ['Lines in one module', String(MODULE_BUDGET.perModuleLines), '451'],
  ]) {
    assert.ok(text.includes(row(scope, cap)), `${scope} row states its code cap`);
    writeFileSync(file, text.replace(row(scope, cap), row(scope, stale)));
    const [failure, ...rest] = documentationBudgetViolations(fixture);
    assert.equal(rest.length, 0, scope);
    assert.equal(failure.kind, 'budget-doc-cap', scope);
    assert.equal(failure.path, 'docs/BUDGETS.md');
    assert.equal(failure.expected, `${scope}: ${cap}`);
  }
});

test('lazy-doc numbers that restate exported code limits match the code', (t) => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  assert.deepEqual(documentedLimitViolations(root), []);
  const fixture = mkdtempSync(join(tmpdir(), 'agentic-os-doc-limits-'));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  cpSync(join(root, 'guides'), join(fixture, 'guides'), { recursive: true });
  for (const [path, from, to] of [['FRONTMATTER', '4,096 nodes', '4,097 nodes'],
    ['GENERATION', '30 seconds', '31 seconds'], ['COLLABORATION', '32 retained', '33 retained'],
    ['COLLABORATION', 'at most ten minutes', 'at most nine minutes']]) {
    const file = join(fixture, `guides/${path}.md`), text = readFileSync(file, 'utf8');
    assert.ok(text.includes(from), `${path} still states ${from}`);
    writeFileSync(file, text.replace(from, to));
    assert.equal(documentedLimitViolations(fixture).length, 1, from);
    writeFileSync(file, text);
  }
});

test('the portable runtime system prompt is exact and within its native byte contract', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const bytes = readFileSync(join(root, 'guides/SYSTEM-PROMPT-RUNTIME.md'));
  assert.equal(bytes.byteLength, 1_000, 'update this exact cost to expose every prompt byte delta');
  assert.ok(bytes.byteLength <= 1_000);
  const prompt = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  assert.ok(prompt.includes('interoperability'));
  assert.equal([...prompt].length, 988);
  assert.ok([...prompt].length <= 1_000);
  assert.ok(prompt.split('\n').every((line) => [...line].length <= DOC_BUDGET.maxLineChars));
  assert.equal(bytes.includes(0x0d), false);
  assert.equal(bytes.at(-1), 0x0a);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    '8902f507356b9cc99283be9501ede626c02258022f2d3a126a7ecdc671b20fea');
});

test('ADLC binds lean time-to-production, budgets, and diff-only integration at every runtime boundary', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const compact = (path) => readFileSync(join(root, path), 'utf8').replace(/\s+/gu, ' ').trim();
  const requirements = new Map([
    ['docs/adlc-runtime-rules.md', [
      'USD 0 per effect and budget. Verify FOSS licenses. No paid plans, upgrades, add-ons or overages.',
      'Verify a hard $0 cap or deny at quota with current provider proof. Allowances, snapshots and alerts fail.',
      'Unknown cost or headroom blocks. Record actual cost or null per effect.',
      '[START](START-WORKFLOW.md) from canonical. Edit disjoint reserved paths only in the lane.',
      'Bind a Mission for material or coordinated work. Routine work stays standalone.',
      'Minimize the diff.',
      'Remove replaced code. Reject forks and overrides.',
      'Set ETA and time/byte/module caps. Refresh on drift. For waits give the blocker and recheck, no ETA.',
      'One owner per effect. Pin its protected revision.',
      'Reuse [checks](../guides/VALIDATION-ECONOMY-EXECUTION.md) on exact inputs and scope. Check gaps once.',
      'LAND one PR per scope. Get independent [review](../guides/REVIEW-PREVIEW.md) and green CI on the exact head.',
      '[END](RELEASE-WORKFLOW.md) from canonical. Reuse valid grants. Ask only for uncovered effects.',
      'Verify protected push CI and any served revision. Resume on events.',
      'Pass ref, diff, checks, risk and next action. [Deploy](../guides/DEPLOY-WORKFLOW.md) separately.',
      'Batch material [PRD/TAD/ADR/MVP/GTM](../DOCUMENTS.md) changes. Skip per-turn records.',
      'Prompt ≤1,000 UTF-8 bytes, LF. Code points secondary, tokens advisory.',
      'Declare always-load byte changes. Replace, defer or reject.',
      'CI runs upstream `npm run evals`. Consumers reference it and never copy it.',
      '[shared UI](../guides/DESIGN-SYSTEM-OWNERSHIP.md)',
      '[autonomy](../guides/AUTONOMOUS-GOAL-PURSUIT.md) on demand.',
      'Require authority and receipts per merge, sync, retirement, cleanup, deploy and rollback.',
    ]],
    ['docs/LIFECYCLE-COMPLETION.md', [
      'Effect plan v4 requires current provider-verified cost evidence; details: [COSTS](../guides/COSTS.md).',
    ]],
    ['guides/DESIGN-SYSTEM-PANEL-OWNERSHIP.md', [
      '`site/icons.json` is the sole role map',
      'Product consumers',
      'local panel shell',
    ]],
    ['guides/COSTS.md', [
      'An effect plan binds the provider, billing mode, evidence digest, exact effect scope and evidence expiry.',
      'Its trusted provider adapter must verify that evidence immediately before effect authority runs and return a current zero-cost verification receipt that covers the complete authorization window.',
      'A below-quota usage view, budget alert, or owner-entered claim is not that receipt.',
    ]],
    ['docs/START-WORKFLOW.md', [
      'npm run lane -- <scope> --write=<paths> [--plan=<PRD-path>]',
      'Edit only in the registered checkout printed by START.',
      'External artifacts alone need no Git lane or END.',
      'Require repo-wide root and nested `.DS_Store` ignores.',
      'Routine work needs no mission; navigation enrolls none. END uses bound workflows; unbound routines stand alone.',
      'Resume open unqueued PRs with history intact; expand scope explicitly.',
      'Bind repo/base/path/bytes; plans grant no effects.',
      'A native allocation can recover a missing cache row; conflicts or unknown bytes need recovery.',
      'Workspace, memory, fleet, recovery and deployment are on demand.',
    ]],
    ['docs/RELEASE-WORKFLOW.md', [
      'npm run land -- --message="feat: ..."',
      'Finish authorized work and affected checks in the lane.',
      'A clean lane can have unpublished commits.',
      'Only the owner can park or abandon work.',
      'Fast-forward the same open, unqueued PR. Preserve history.',
      'Run END from canonical for authorized effects only.',
      'use `npm run check -- --ci-run=<run id>` to skip tests covered by passing CI.',
      'Keep required PR and protected push checks distinct.',
      'npm run end -- --ref=<lane> --stopped',
      '`--timings` to emit one JSON line per measured stage to stderr',
      'END binds the published head and profile effects.',
      'Merge requires green checks, [candidate review](../guides/REVIEW-PREVIEW.md), and verified zero-cost provider effects.',
      'The protected `main` grant covers only its declared change classes',
      'fresh-base checks remain enforced for administrators',
      'Outside the grant, get exact approval after CI before passing `--authority-head=<sha>`.',
      'Exit `2` reports a wait or missing grant; resolve it and rerun the same command. Receipts grant no authority.',
      'Merge, sync, recoverable cleanup, and allocation release retain separate proof. Refs/objects and unrelated bytes stay.',
      'Tracked edits, collisions or identity drift require recovery.',
      'Source closure never implies product delivery.',
    ]],
    ['PRD-TAD-ADR-MVP-GTM-PREFLIGHT.md', [
      'guideline_revision: "1.4.9"',
      'guideline_source: "docs/adlc-runtime-rules.md"',
    ]],
    ['guides/SYSTEM-PROMPT-RUNTIME.md', [
      'SSOT=guides/SYSTEM-PROMPT-RUNTIME.md.',
      '$0; FOSS; no paid/add-ons/overages; deny quota',
      'Provider hard cap $0;',
      'quota≠proof; unknown cost/headroom blocks.',
      'No guesses/detours/duplicate checks',
      'fix owner; reuse/remove; contract-only shims.',
      'Sprint: ETA+time/byte/module caps;',
      'lazy-load; drift refresh.',
      '1 owner/candidate/effect; event wait; bounded recheck',
      'PRD-TAD-ADR-MVP-GTM: batch; no per-turn',
      'cleanup global/local; green proof+authority/effect/receipt',
    ]],
    ['AGENTS.md', [
      'Follow `guides/SYSTEM-PROMPT-RUNTIME.md`, `docs/adlc-runtime-rules.md`',
      'the one workflow relevant to this task.',
      'If scope, owner, or authority is unclear, pause the dependent effect',
    ]],
    ['docs/BUDGETS.md', [
      'Universal runtime prompt | 1,000 UTF-8 bytes | `bin/agentic-os-doc-budget.mjs`',
      'states its projected byte delta and fits the configured budget',
      'module pattern states its per-scenario multiplier and projected module delta',
      'token estimates are advisory because tokenizers vary by model and provider',
      'Caps change only with reviewed scope.',
    ]],
  ]);
  for (const [path, markers] of requirements) {
    const text = compact(path);
    for (const marker of markers) assert.ok(text.includes(marker), `${path} missing: ${marker}`);
  }
  for (const path of ['docs/START-WORKFLOW.md', 'docs/RELEASE-WORKFLOW.md']) {
    assert.doesNotMatch(compact(path), /bounded active-work ETA/u,
      `${path} must reference rather than fork the global prompt rule`);
  }
  const sharedUiContract = compact('guides/DESIGN-SYSTEM-PANEL-OWNERSHIP.md');
  for (const role of ['search', 'pin', 'apply', 'reset', 'minimize', 'restore', 'close']) {
    assert.ok(sharedUiContract.includes(`\`${role}\``), `shared panel role missing: ${role}`);
  }
});

test('shared navigation checks reject a second shell, stylesheet or modified owner projection', async () => {
  const { checkProjection, checkRouteEntries } = await import('../scripts/check-shared-toolbar.mjs');
  const entry = '<!-- toolbar --><link href="./base.css">';
  const check = source => checkRouteEntries([['desk', source], ['journal', entry]],
    '<!-- toolbar -->', /class="agentic-toolbar"/u, 'href="./base.css"');
  check(entry);
  for (const invalid of [entry + entry, entry.replace('base.css', 'local.css'), entry + '<nav class="agentic-toolbar">'])
    assert.throws(() => check(invalid));
  const bytes = Buffer.from('shared'), pin = (await import('node:crypto')).createHash('sha256').update(bytes).digest('hex');
  checkProjection('toolbar.css', bytes, Buffer.from(bytes), pin);
  assert.throws(() => checkProjection('toolbar.css', bytes, Buffer.from('fork'), pin));
});

test('rule-identity distinguishes the pinned universal guidelines from the agent runtime rules', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const text = readFileSync(join(root, 'docs/adlc-runtime-rules.md'), 'utf8');
  const match = text.match(/^---\n([\s\S]+?)\n---\n/u);
  assert.ok(match, 'ADLC guideline requires YAML frontmatter');
  const entries = match[1].split('\n').map((line) => {
    const field = line.match(/^([a-z_]+): (\S(?:.*\S)?)$/u);
    assert.ok(field, `invalid ADLC frontmatter line: ${line}`);
    return [field[1], field[2]];
  });
  assert.equal(new Set(entries.map(([key]) => key)).size, entries.length);
  const rules = Object.fromEntries(entries);
  assert.deepEqual(rules, {
    schema: 'agentic-os/adlc-guidelines/v1', title: 'ADLC Runtime Rules', doc_type: 'guidelines',
    version: '1.4.9', owner: 'agentic-os', universal_scope: 'false',
    supersedes: 'agentic-sdlc', runtime_contract: 'enforced',
    runtime_evaluator: 'npm run evals', execution_policy: 'lean-time-bound-budget-driven-sprints',
    load_policy: 'lazy-beyond-always-load', integration_policy: 'minimal-diff-protected-merge',
    runtime_policy: 'fail-closed',
    lifecycle_status: 'active',
  });
  assert.deepEqual([...text.matchAll(/^# (.+)$/gmu)].map(match => match[1]), [rules.title]);
  const registry = JSON.parse(readFileSync(join(root, 'catalog/owner-reuse.json'), 'utf8'));
  const upstream = registry.references.find(row => row.id === 'guideline/adlc');
  const assets = registry.assets.filter(([owner, path]) => owner === upstream.owner && path === upstream.path);
  // This immutable blob carries the external title, scope and owner used by the offline comparison.
  assert.deepEqual(assets, [['huijoohwee.github.io', 'guidelines/adlc-guidelines.md', 'e6c19cf1f97553fa6c9631e248d6ead02fa29389']]);
  const identities = [rules, { title: 'ADLC Guidelines', owner: 'Orchestrator function', universal_scope: 'true' }];
  assert.equal(new Set(identities.map(rule => rule.title)).size, identities.length);
  assert.ok(identities.every(rule => rule.owner.trim()));
  assert.equal(identities.filter(rule => rule.universal_scope === 'true').length, 1);
});

test('required CI continuously evaluates the root-owned ADLC contract', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const packageDocument = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(packageDocument.scripts.test,
    'node bin/agentic-os-tests.mjs affected');
  assert.equal(packageDocument.scripts.check, 'node bin/agentic-os-tests.mjs affected');
  assert.equal(packageDocument.scripts.end,
    'node bin/agentic-os.mjs release-common complete-adlc --apply --timeout-ms=300000');
  const endArgs = ['complete-adlc', '--apply', '--timeout-ms=300000'];
  assert.match(validateCommandArguments('release-common', endArgs) ?? '', /missing --ref/u);
  assert.match(validateCommandArguments('release-common', [...endArgs, '--ref=agent/test/lane']) ?? '', /--stopped/u);
  assert.equal(validateCommandArguments('release-common', [...endArgs, '--ref=agent/test/lane', '--stopped']), null);
  assert.equal(packageDocument.scripts['check:ci'], 'node bin/agentic-os-test-ci.mjs');
  assert.equal(packageDocument.scripts.evals,
    'npm run readiness:check && npm run docs:check && npm run modules:check && npm run csp:check && npm run published-surface');
  const workflow = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
  assert.equal(ciBudgetsJobIsExact(workflow), true);
  assert.deepEqual(workflowMergeGroupChecks(workflow), ['test', 'budgets']);
  assert.equal(ciBudgetsJobIsExact(workflow.replace('      - run: npm run evals',
    '      # - run: npm run evals')), false);
  assert.equal(ciBudgetsJobIsExact(workflow.replace('      - run: npm run evals', '') +
    '\n  decoy:\n    steps:\n      - run: npm run evals\n'), false);
  assert.equal(ciBudgetsJobIsExact(workflow.replace('      - run: npm run evals',
    '      - run: npm run evals\n        continue-on-error: true')), false);
  assert.equal(ciBudgetsJobIsExact(workflow.replace('      - run: npm run evals',
    '      - run: npm pkg set scripts.evals=true\n      - run: npm run evals')), false);
  assert.equal(ciBudgetsJobIsExact(workflow.replace('working-directory: ${{ github.workspace }}',
    'working-directory: fixture')), false);
  assert.equal(ciBudgetsJobIsExact(workflow.replace('      - run: npm run evals',
    '      - run: npm run evals\n        if : false')), false);
  const job = workflow.slice(workflow.indexOf('  budgets:'));
  assert.equal(ciBudgetsJobIsExact(`name: decoy\nx: |\n${job}`), false);
  assert.equal(ciBudgetsJobIsExact(`jobs:\n  test:\nroot: |\n${job}`), false);
  assert.equal(ciBudgetsJobIsExact(`jobs:\n  test:\n"root": |\n${job}`), false);
  const guide = readFileSync(join(root, 'guides/AUTONOMOUS-GOAL-PURSUIT.md'), 'utf8');
  assert.match(guide, /on-demand ADLC guide, not an always-load instruction/u);
  assert.match(guide, /smallest valuable vertical slice that can reach production within the sprint cap/u);
  assert.match(guide, /Whole-file replacement is valid only when the\s+whole file is the scoped change/u);
  assert.match(guide, /At the time cap, finish a safe atomic slice or replan from evidence/u);
  assert.match(guide, /After the same approach fails twice/u);
  assert.match(guide, /shared-state repair gets one attempt/u);
});

test('root-owned runtime evaluation fails closed on installed prompt or binding drift', (t) => {
  const source = fileURLToPath(new URL('..', import.meta.url));
  const root = mkdtempSync(join(tmpdir(), 'agentic-os-runtime-eval-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const directory of ['docs', 'guides']) cpSync(join(source, directory), join(root, directory),
    { recursive: true });
  assert.deepEqual(runtimeContractViolations(root), []);
  const promptPath = join(root, 'guides/SYSTEM-PROMPT-RUNTIME.md');
  const driftedPrompt = Buffer.from(readFileSync(promptPath));
  driftedPrompt[0] = driftedPrompt[0] === 0x47 ? 0x67 : 0x47;
  writeFileSync(promptPath, driftedPrompt);
  assert.ok(runtimeContractViolations(root).some((item) => item.kind === 'runtime-prompt-digest'));
  writeFileSync(promptPath, readFileSync(join(source, 'guides/SYSTEM-PROMPT-RUNTIME.md')));
  const guidelinePath = join(root, 'docs/adlc-runtime-rules.md');
  writeFileSync(guidelinePath, readFileSync(guidelinePath, 'utf8')
    .replace('runtime_evaluator: npm run evals', 'runtime_evaluator: local-copy'));
  assert.ok(runtimeContractViolations(root)
    .some((item) => item.kind === 'runtime-evaluator-binding'));
  rmSync(promptPath);
  assert.deepEqual(runtimeContractViolations(root).map((item) => item.kind),
    ['runtime-prompt-unreadable', 'runtime-evaluator-binding']);
  writeFileSync(guidelinePath, readFileSync(join(source, 'docs/adlc-runtime-rules.md')));
  symlinkSync(join(source, 'guides/SYSTEM-PROMPT-RUNTIME.md'), promptPath);
  assert.ok(runtimeContractViolations(root)
    .some((item) => item.kind === 'runtime-prompt-unreadable'));
  rmSync(promptPath);
  writeFileSync(promptPath, readFileSync(join(source, 'guides/SYSTEM-PROMPT-RUNTIME.md')));
  writeFileSync(guidelinePath, readFileSync(guidelinePath, 'utf8') +
    '\n<!-- runtime_evaluator: npm run evals -->\n');
  assert.deepEqual(runtimeContractViolations(root), []);
  for (const [active, drift, kind] of [
    ['title: ADLC Runtime Rules', 'title: ADLC Guidelines', 'runtime-frontmatter-binding'],
    ['universal_scope: false', 'universal_scope: true', 'runtime-frontmatter-binding'],
    ['runtime_evaluator: npm run evals', 'runtime_evaluator: local-copy',
      'runtime-evaluator-binding'],
    ['execution_policy: lean-time-bound-budget-driven-sprints', 'execution_policy: unbounded',
      'runtime-execution-policy'],
    ['load_policy: lazy-beyond-always-load', 'load_policy: eager', 'runtime-load-policy'],
    ['integration_policy: minimal-diff-protected-merge', 'integration_policy: whole-file-copy',
      'runtime-integration-policy'],
  ]) {
    writeFileSync(guidelinePath, readFileSync(join(source, 'docs/adlc-runtime-rules.md'), 'utf8')
      .replace(active, drift));
    assert.ok(runtimeContractViolations(root).some((item) => item.kind === kind));
  }
  writeFileSync(guidelinePath, readFileSync(join(source, 'docs/adlc-runtime-rules.md'), 'utf8')
    .replace('lifecycle_status: active', 'unknown_policy: true\nlifecycle_status: active'));
  assert.ok(runtimeContractViolations(root).some((item) => item.kind === 'runtime-frontmatter-shape'));
  writeFileSync(guidelinePath, readFileSync(join(source, 'docs/adlc-runtime-rules.md')));
  cpSync(join(source, '.github'), join(root, '.github'), { recursive: true });
  writeFileSync(join(root, '.git'), 'gitdir: fixture\n');
  assert.deepEqual(runtimeContractViolations(root), []);
  const workflowPath = join(root, '.github/workflows/ci.yml');
  writeFileSync(workflowPath, readFileSync(workflowPath, 'utf8')
    .replace('working-directory: ${{ github.workspace }}', 'working-directory: fixture'));
  assert.ok(runtimeContractViolations(root).some((item) => item.kind === 'runtime-ci-contract'));
});

test('this repository is inside its own module budget', () => {
  const { found, entries, total, surfaces } = moduleViolations();
  assert.deepEqual(found, [], `module budget violations: ${JSON.stringify(found, null, 2)}`);
  assert.ok(entries.length >= 51 && entries.length <= MODULE_BUDGET.modules);
  const retirement = entries.find((entry) => entry.path === 'src/branch-retirement.mjs');
  assert.ok(retirement);
  assert.ok(retirement.lines <= 400);
  assert.ok(entries.length <= MODULE_BUDGET.modules);
  assert.ok(total > 0 && !('totalLines' in MODULE_BUDGET));
  assert.ok(surfaces.bin.entries.length <= MODULE_BUDGET.binModules);
  assert.ok(surfaces.runtime.entries.length <= MODULE_BUDGET.runtimeModules);
  for (const path of [
    'src/authority-record.mjs',
    'src/recovery-candidate.mjs',
    'src/recovery-inventory.mjs',
    'src/github-authority.mjs',
    'src/github-authority-issuer.mjs',
    'src/github-authority-operation.mjs',
  ]) assert.ok(entries.some((entry) => entry.path === path), path);
});

test('the module budget rejects scenario multiplication without retaining historical ceremony', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const document = readFileSync(join(root, 'docs/BUDGETS.md'), 'utf8');
  assert.match(document,
    /per-scenario quadruple of\s+contract, controller, adapter, and evidence module multiplies/u);
  assert.match(document, /states its per-scenario multiplier and projected module delta/u);
  assert.match(document, /New behavior belongs in the state table or an existing responsibility owner/u);
  assert.doesNotMatch(document, /increase from \d+ to \d+/u);
});

test('per-scenario module families are forbidden by name', () => {
  assert.ok(FORBIDDEN_SUFFIXES.includes('-controller.mjs'));
  assert.ok(FORBIDDEN_SUFFIXES.includes('-repository-adapter.mjs'));
});

function instructionFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'agentic-os-instruction-audit-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q'], { cwd: root });
  return root;
}

function writeInstructionFixtureFile(root, path, value) {
  const fullPath = join(root, path);
  mkdirSync(join(fullPath, '..'), { recursive: true });
  writeFileSync(fullPath, value);
}

test('inventory lists only tracked markdown paths with exact UTF-8 bytes and family labels', (t) => {
  const root = instructionFixture(t);
  const agents = [
    '---',
    'title: "Fixture 🧪"',
    '---',
    '# Fixture',
    'Run `npm run check` after changes.',
    'The API accepts `Record<string, string>` values.',
    'Prefer descriptive names when domain context is unclear.',
    '```text',
    'Always publish without validation.',
    '```',
    '',
  ].join('\r\n');
  writeInstructionFixtureFile(root, 'AGENTS.md', agents);
  writeInstructionFixtureFile(root, '.cursor/rules/agent.mdc', [
    '---', 'description: fixture', '---', '# Cursor rule', 'Do not use unvalidated input.', '',
  ].join('\n'));
  writeInstructionFixtureFile(root, 'skills/demo/SKILL.md', '# Demo skill\nChoose a technique that matches the repository.\n');
  writeInstructionFixtureFile(root, 'docs/architecture.md', '# Architecture\nThe interface is `Result<T>`.\n');
  writeInstructionFixtureFile(root, 'notes.md', '# Notes\nThis repository has a small fixture.\n');
  writeInstructionFixtureFile(root, 'tracked.txt', 'ignored');
  writeInstructionFixtureFile(root, 'untracked.md', 'Always ignore this file.\n');
  execFileSync('git', ['add', 'AGENTS.md', '.cursor', 'skills', 'docs', 'notes.md', 'tracked.txt'], { cwd: root });

  const first = buildInventory(root);
  const second = buildInventory(root);
  assert.deepEqual(first, second);
  const compact = compactInventory(first);
  assert.deepEqual(compact.files[1].claims, [[5, 'mechanically-enforceable'], [6, 'restates-code-or-types'], [7, 'irreducible-judgment']]);
  assert.equal(first.schema, 'agentic-os/instruction-inventory/v1');
  assert.deepEqual(first.files.map((row) => row.path), [
    '.cursor/rules/agent.mdc', 'AGENTS.md', 'docs/architecture.md',
    'notes.md', 'skills/demo/SKILL.md',
  ]);
  const byPath = new Map(first.files.map((row) => [row.path, row]));
  assert.equal(byPath.get('AGENTS.md').bytes, Buffer.byteLength(agents, 'utf8'));
  assert.equal(byPath.get('AGENTS.md').family, 'rule');
  assert.equal(byPath.get('.cursor/rules/agent.mdc').family, 'rule');
  assert.equal(byPath.get('skills/demo/SKILL.md').family, 'skill');
  assert.equal(byPath.get('docs/architecture.md').family, 'architecture/spec');
  assert.equal(byPath.get('notes.md').family, 'other');
  assert.deepEqual(byPath.get('AGENTS.md').claims.map(({ line, class: kind }) => [line, kind]), [
    [5, 'mechanically-enforceable'],
    [6, 'restates-code-or-types'],
    [7, 'irreducible-judgment'],
  ]);
  assert.deepEqual(byPath.get('.cursor/rules/agent.mdc').claims.map(({ line, class: kind }) => [line, kind]), [
    [5, 'mechanically-enforceable'],
  ]);
  assert.deepEqual(byPath.get('skills/demo/SKILL.md').claims.map(({ line, class: kind }) => [line, kind]), [
    [2, 'irreducible-judgment'],
  ]);
  assert.deepEqual(byPath.get('docs/architecture.md').claims.map(({ line, class: kind }) => [line, kind]), [
    [2, 'restates-code-or-types'],
  ]);
});

test('claim categories and Markdown exclusions are stable heuristics', () => {
  assert.equal(classifyClaim('The API accepts a `Record<string, string>`.'), 'restates-code-or-types');
  assert.equal(classifyClaim('Run `npm run check` after changes.'), 'mechanically-enforceable');
  assert.equal(classifyClaim('Prefer a familiar term when the context is unclear.'), 'irreducible-judgment');
  assert.deepEqual(extractClaims([
    '---', 'title: ignored', '---', '# Heading', '',
    '```md', 'Never treat this as a prose claim.', '```',
    'Choose the narrowest safe option.',
  ].join('\n')).map(({ line }) => line), [9]);
});

test('root parsing accepts only one absolute --root path', () => {
  assert.equal(parseRootArgs([], '/tmp'), '/tmp');
  assert.equal(parseRootArgs(['--root=/tmp/fixture'], '/other'), '/tmp/fixture');
  assert.equal(parseRootArgs(['--compact'], '/tmp'), '/tmp');
  assert.throws(() => parseRootArgs(['--root=relative'], '/tmp'), /absolute path/u);
  assert.throws(() => parseRootArgs(['--root=/a', '--root=/b'], '/tmp'), /duplicate/u);
  assert.throws(() => parseRootArgs(['--unknown'], '/tmp'), /unknown option/u);
});

test('tracked inventory CLI emits byte-stable JSON and rejects a non-repository root', (t) => {
  const root = instructionFixture(t);
  writeInstructionFixtureFile(root, 'README.md', '# Readme\nRun `npm test`.\n');
  execFileSync('git', ['add', 'README.md'], { cwd: root });
  const script = fileURLToPath(new URL('../scripts/instruction-audit.mjs', import.meta.url));
  const first = execFileSync(process.execPath, [script, `--root=${root}`], { encoding: 'utf8' });
  const second = execFileSync(process.execPath, [script, `--root=${root}`], { encoding: 'utf8' });
  assert.equal(first, second);
  assert.equal(JSON.parse(first).files[0].path, 'README.md');
  const compact = execFileSync(process.execPath, [script, `--root=${root}`, '--compact'], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(compact).files[0].claims, [[2, 'mechanically-enforceable']]);
  const outside = mkdtempSync(join(tmpdir(), 'agentic-os-not-git-'));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  assert.throws(() => buildInventory(outside), /git ls-files/u);
});

test('repository inventory has no stale live runtime source path', () => {
  const root = new URL('..', import.meta.url);
  const audit = readFileSync(new URL('guides/COMMERCE-PERFORMANCE-AUDIT.md', root), 'utf8');
  assert.match(audit, /agentic-os\/docs\/\{START-WORKFLOW,RELEASE-WORKFLOW,adlc-runtime-rules\}\.md/u);
  assert.doesNotMatch(audit, /docs\/adlc-guidelines\.md/u);
});
