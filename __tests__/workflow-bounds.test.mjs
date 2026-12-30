import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkChangedDesignStyles } from '../scripts/check-design-token-overrides.mjs';
import { createRepositoryProfile } from '../src/governance.mjs';
import {
  validateMatrix, checkOwnerAuthenticity, checkValueEquivalence,
  checkPaletteDerivation, checkIndirectConsumption, checkNoCentralOverrides,
} from '../scripts/check-design-conformance.mjs';
import {
  observe,
  PROTECTED_WORKFLOW_LIMITS,
  protectedWorkflowSupportsMergeGroup,
  PROVIDER_CAPABILITIES,
} from '../src/queue.mjs';

const runGit = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
function repository(t, name) {
  const cwd = mkdtempSync(join(tmpdir(), `agentic-os-${name}-`));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  runGit(cwd, 'init', '--quiet', '--initial-branch=trunk');
  runGit(cwd, 'config', 'user.name', 'Fixture');
  runGit(cwd, 'config', 'user.email', 'fixture@example.invalid');
  mkdirSync(join(cwd, '.github', 'workflows'), { recursive: true });
  return cwd;
}
function commit(cwd) {
  runGit(cwd, 'add', '.github/workflows');
  runGit(cwd, 'commit', '--quiet', '--message', 'workflows');
}
const policy = { protectedRef: 'HEAD', requiredChecks: ['test'] };

test('protected workflow discovery enforces count, per-file, and aggregate byte budgets', async (t) => {
  await t.test('count', (child) => {
    const cwd = repository(child, 'workflow-count');
    for (let index = 0; index <= PROTECTED_WORKFLOW_LIMITS.count; index += 1) {
      writeFileSync(join(cwd, '.github', 'workflows', `${index}.yml`), 'on: push\n');
    }
    commit(cwd);
    assert.throws(() => protectedWorkflowSupportsMergeGroup(cwd, policy), /count budget/u);
  });
  await t.test('per-file bytes', (child) => {
    const cwd = repository(child, 'workflow-file-bytes');
    writeFileSync(join(cwd, '.github', 'workflows', 'large.yml'),
      Buffer.alloc(PROTECTED_WORKFLOW_LIMITS.perFileBytes + 1, 0x61));
    commit(cwd);
    assert.throws(() => protectedWorkflowSupportsMergeGroup(cwd, policy), /file byte budget/u);
  });
  await t.test('aggregate bytes', (child) => {
    const cwd = repository(child, 'workflow-total-bytes');
    const bytes = Buffer.alloc(Math.floor(PROTECTED_WORKFLOW_LIMITS.aggregateBytes / 5) + 1, 0x61);
    for (let index = 0; index < 5; index += 1) {
      writeFileSync(join(cwd, '.github', 'workflows', `${index}.yml`), bytes);
    }
    commit(cwd);
    assert.throws(() => protectedWorkflowSupportsMergeGroup(cwd, policy), /aggregate byte budget/u);
  });
});

test('only direct YAML workflow files can prove merge-group check support', (t) => {
  const cwd = repository(t, 'workflow-file-selection');
  const decoy = ['on: merge_group', 'jobs:', '  test:', '    runs-on: ubuntu-latest', ''].join('\n');
  writeFileSync(join(cwd, '.github', 'workflows', 'decoy.txt'), decoy);
  mkdirSync(join(cwd, '.github', 'workflows', 'nested'));
  writeFileSync(join(cwd, '.github', 'workflows', 'nested', 'decoy.yml'), decoy);
  commit(cwd);
  assert.equal(protectedWorkflowSupportsMergeGroup(cwd, policy), false);
});

test('a symlink-mode workflow blob cannot prove merge-group support', (t) => {
  const cwd = repository(t, 'workflow-symlink');
  symlinkSync('on: merge_group\njobs:\n  test:\n    runs-on: ubuntu-latest\n',
    join(cwd, '.github', 'workflows', 'decoy.yml'));
  commit(cwd);
  assert.throws(() => protectedWorkflowSupportsMergeGroup(cwd, policy), /not a regular blob/u);
});

test('a protected workflow read failure becomes incomplete provider observation', (t) => {
  const cwd = repository(t, 'workflow-read-failure');
  writeFileSync(join(cwd, '.github', 'workflows', 'integration.yml'), [
    'on: merge_group', 'jobs:', '  test:', '    runs-on: ubuntu-latest', '',
  ].join('\n'));
  commit(cwd);
  runGit(cwd, 'remote', 'add', 'origin', 'https://github.com/owner/repo.git');
  const profile = createRepositoryProfile({
    repository: 'github.com/owner/repo',
    canonical: {
      localRef: 'refs/heads/trunk',
      remoteRef: 'refs/remotes/origin/trunk',
    },
    adapters: {
      repository: { id: 'git', version: '1' },
      provider: { id: 'github', version: '1' },
    },
    capabilities: [
      PROVIDER_CAPABILITIES.PULL_REQUEST,
      PROVIDER_CAPABILITIES.MERGE_QUEUE,
    ],
    requiredChecks: ['test'],
  });
  const provider = (args) => {
    if (args[0] === 'repo') return {
      nameWithOwner: 'owner/repo',
      defaultBranchRef: { name: 'trunk' },
      url: 'https://github.com/owner/repo',
    };
    if (args[0] === 'pr') return [];
    if (args[1] === 'repos/owner/repo') return { delete_branch_on_merge: false };
    if (args[1] === 'repos/owner/repo/rulesets') return [{ id: 1 }];
    if (args[1] === 'repos/owner/repo/rulesets/1') return {
      target: 'branch', enforcement: 'active',
      conditions: { ref_name: { include: ['refs/heads/trunk'], exclude: [] } },
      rules: [
        { type: 'pull_request', parameters: { allowed_merge_methods: ['squash'] } },
        { type: 'merge_queue', parameters: { merge_method: 'SQUASH' } },
        { type: 'required_status_checks', parameters: {
          strict_required_status_checks_policy: false,
          required_status_checks: [{ context: 'test' }],
        } },
      ],
    };
    if (args[1] === 'repos/owner/repo/branches/trunk/protection') return {};
    return assert.fail(`unexpected provider call: ${args.join(' ')}`);
  };
  const state = observe({ cwd, profile, provider, providerAvailable: () => true });
  assert.equal(state.mergeGroupSupported, null);
  assert.ok(state.observationErrors.includes('protected-workflows'));
});

// Fleet design-token conformance gate (scripts/check-design-conformance.mjs).
const dcSha = bytes => createHash('sha256').update(bytes).digest('hex');
const dcOid = 'a'.repeat(40);
const dcTarget = 'b'.repeat(40);
const dcOwnerId = 'github.com/huijoohwee/agentic-design-system';
const dcProjectionBytes = Buffer.from(':root{--agentic-row-height:38px}\n');
const dcProjectionSha = `sha256:${dcSha(dcProjectionBytes)}`;
const dcSourceBytes = Buffer.from('{"tokens":[]}\n');
const dcSourceSha = `sha256:${dcSha(dcSourceBytes)}`;

function dcRepo(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'design-conformance-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'user.name', 'fixture');
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  git('add', '-A');
  git('commit', '-q', '-m', 'fixture');
  const head = git('rev-parse', 'HEAD').trim();
  const blob = (file, revision = head) => execFileSync('git', ['-C', root, 'show', `${revision}:${file}`], { maxBuffer: 500000 });
  return { head, path: root, blob, text: file => blob(file).toString(), json: file => JSON.parse(blob(file).toString()) };
}

function dcMatrix() {
  return {
    schema: 'agentic-os/design-consumer-matrix/v1',
    owner: 'github.com/huijoohwee/agentic-os',
    designSystemOwner: dcOwnerId,
    alignment: {
      policy: 'unified-release-with-bounded-value-equivalent-skew',
      targetRevision: dcTarget, sharedUiSourceSha256: dcSourceSha, sharedUiProjectionSha256: dcProjectionSha,
      convergence: 'next-design-system-release', note: 'fixture',
    },
    consumers: [{
      repository: 'github.com/huijoohwee/agentic-sheets', kind: 'vendored-pin',
      pinPath: 'design/shared-ui-profile.pin.json', registryRevision: dcOid, alignment: 'value-equivalent-skew',
      sharedUiProjectionPath: 'site/vendor/shared-ui-profile.css', ownedStylesheets: ['sheets/styles.css'],
    }],
  };
}

test('design consumer matrix self-check accepts a well-formed inventory and rejects drift', () => {
  validateMatrix(dcMatrix());
  const bad = dcMatrix();
  bad.alignment.targetRevision = 'short';
  assert.throws(() => validateMatrix(bad), /target revision/u);
  const dup = dcMatrix();
  dup.consumers.push({ ...dup.consumers[0] });
  assert.throws(() => validateMatrix(dup), /duplicate consumer/u);
  const policy = dcMatrix();
  policy.alignment.policy = 'free-version-choice';
  assert.throws(() => validateMatrix(policy), /alignment policy/u);
  const legacy = dcMatrix();
  legacy.consumers = [{ repository: 'github.com/huijoohwee/agentic-canvas-os', kind: 'indirect', via: 'github.com/huijoohwee/agentic-graph', consumptionPath: 'web/build.mjs', consumptionMarker: 'agentic-graph/observability-build/v1', legacyStylesheet: { path: 'web/styles.css', active: true, reachabilityEvidence: 'x' }, ownedStylesheets: [] }];
  assert.throws(() => validateMatrix(legacy), /inactive with reachability evidence/u);
});

test('design owner authenticity rejects forked source or projection bytes', t => {
  const owner = dcRepo(t, { 'site/tokens/shared-ui-profile.json': dcSourceBytes, 'site/vendor/shared-ui-profile.css': dcProjectionBytes });
  const pin = { sourceRevision: owner.head, sourceSha256: dcSourceSha, sourcePath: 'site/tokens/shared-ui-profile.json', registryRevision: owner.head, projectionSha256: dcProjectionSha, projectionPath: 'site/vendor/shared-ui-profile.css' };
  checkOwnerAuthenticity(owner, pin, 'sheets');
  assert.throws(() => checkOwnerAuthenticity(owner, { ...pin, projectionSha256: `sha256:${dcSha(Buffer.from('fork'))}` }, 'sheets'), /projection differs/u);
  assert.throws(() => checkOwnerAuthenticity(owner, { ...pin, sourceSha256: `sha256:${dcSha(Buffer.from('fork'))}` }, 'sheets'), /source differs/u);
});

test('design value equivalence rejects delivered-value drift', () => {
  checkValueEquivalence(dcProjectionSha, dcProjectionSha, 'sheets');
  assert.throws(() => checkValueEquivalence(`sha256:${dcSha(Buffer.from('other'))}`, dcProjectionSha, 'sheets'), /drift from the alignment target/u);
});

test('design palette derivation rejects local re-authoring and forked projection', t => {
  const paletteBytes = Buffer.from('{"intents":{"primary":{"text":"text-blue-600 dark:text-blue-400"}}}\n');
  const owner = dcRepo(t, { 'site/ui-intent-palette.json': paletteBytes });
  const palette = { ownerPath: 'site/ui-intent-palette.json', projectionPath: 'grph-shared/src/ui/ui-intent-palette.json', pinPath: 'grph-shared/src/ui/ui-intent-palette.pin.json', derivationPath: 'grph-shared/src/ui/intentTokens.ts', forbiddenLiteral: 'text-blue-600' };
  const pin = JSON.stringify({ owner: dcOwnerId, sourceRevision: owner.head, sourceSha256: `sha256:${dcSha(paletteBytes)}` });
  const good = dcRepo(t, {
    'grph-shared/src/ui/ui-intent-palette.json': paletteBytes,
    'grph-shared/src/ui/ui-intent-palette.pin.json': pin,
    'grph-shared/src/ui/intentTokens.ts': "import palette from './ui-intent-palette.json';\nexport const UI_INTENT_TOKENS = palette.intents;\n",
  });
  checkPaletteDerivation(owner, good, palette, owner.head, 'graph');
  const reauthored = dcRepo(t, {
    'grph-shared/src/ui/ui-intent-palette.json': paletteBytes,
    'grph-shared/src/ui/ui-intent-palette.pin.json': pin,
    'grph-shared/src/ui/intentTokens.ts': "export const UI_INTENT_TOKENS = { primary: { text: 'text-blue-600 dark:text-blue-400' } };\n",
  });
  assert.throws(() => checkPaletteDerivation(owner, reauthored, palette, owner.head, 'graph'), /re-authors central intent values/u);
  const forked = dcRepo(t, {
    'grph-shared/src/ui/ui-intent-palette.json': Buffer.from('{"intents":{}}\n'),
    'grph-shared/src/ui/ui-intent-palette.pin.json': pin,
    'grph-shared/src/ui/intentTokens.ts': "import palette from './ui-intent-palette.json';\nexport const UI_INTENT_TOKENS = palette.intents;\n",
  });
  assert.throws(() => checkPaletteDerivation(owner, forked, palette, owner.head, 'graph'), /vendored palette differs/u);
});

test('design indirect consumption rejects a reachable legacy stylesheet', t => {
  const entry = { consumptionPath: 'web/build.mjs', consumptionMarker: 'agentic-graph/observability-build/v1', legacyStylesheet: { path: 'web/styles.css', active: false, reachabilityEvidence: 'unreferenced' } };
  const good = dcRepo(t, { 'web/build.mjs': "const schema='agentic-graph/observability-build/v1';\n", 'web/index.html': '<link href="./app.css">', 'web/styles.css': ':root{--bg:#000}' });
  checkIndirectConsumption(good, entry, 'canvas');
  const reachable = dcRepo(t, { 'web/build.mjs': "const schema='agentic-graph/observability-build/v1';\n", 'web/index.html': '<link href="./styles.css">', 'web/styles.css': ':root{--bg:#000}' });
  assert.throws(() => checkIndirectConsumption(reachable, entry, 'canvas'), /reachable/u);
  const noMarker = dcRepo(t, { 'web/build.mjs': "const schema='other';\n", 'web/styles.css': ':root{--bg:#000}' });
  assert.throws(() => checkIndirectConsumption(noMarker, entry, 'canvas'), /verified Graph output/u);
});

test('design central-variable override scan rejects redeclaration in authored stylesheets', t => {
  const centralVars = new Set(['--agentic-row-height', '--agentic-font-size-body']);
  const clean = dcRepo(t, { 'sheets/styles.css': ':root{--local-gap:12px}' });
  checkNoCentralOverrides(clean, ['sheets/styles.css'], centralVars, 'sheets');
  const override = dcRepo(t, { 'sheets/styles.css': ':root{--agentic-row-height:40px}' });
  assert.throws(() => checkNoCentralOverrides(override, ['sheets/styles.css'], centralVars, 'sheets'), /redeclares centrally owned/u);
});

test('design conformance rejects nested surface overrides and escaped token names', t => {
  const centralVars = new Set(['--agentic-font-size-body']);
  const approved = dcRepo(t, { 'ui.css': '/* --agentic-font-size-body: 20px */ .report{font-size:var(--agentic-font-size-body)} .agentic-toolbar{grid-area:tools}' });
  checkNoCentralOverrides(approved, ['ui.css'], centralVars, 'report');
  const bad = dcRepo(t, { 'ui.css': '@media screen { .agentic-popover-surface { border-width: 5px } }' });
  assert.throws(() => checkNoCentralOverrides(bad, ['ui.css'], centralVars, 'report'), /redefines a shared surface/u);
  const escaped = dcRepo(t, { 'ui.css': String.raw`:root{--agentic-\66 ont-size-body: 20px}` });
  assert.throws(() => checkNoCentralOverrides(escaped, ['ui.css'], centralVars, 'report'), /redeclares centrally owned --agentic-font-size-body/u);
});

test('fleet design gate rejects new CSS overrides and accepts a geometry input', t => {
  const git = (root, args) => execFileSync('git', ['-C', root, ...args]);
  const repo = dcRepo(t, { 'sheets/styles.css': '.sheet { min-width: 0 }' });
  const options = { repository: 'github.com/huijoohwee/agentic-sheets', root: repo.path, base: repo.head, git,
    matrix: { consumers: [{ repository: 'github.com/huijoohwee/agentic-sheets', kind: 'vendored-pin' }] } };
  const commit = (file, content) => {
    writeFileSync(join(repo.path, file), content);
    git(repo.path, ['add', file]);
    git(repo.path, ['commit', '-qm', 'candidate']);
    return git(repo.path, ['rev-parse', 'HEAD']).toString().trim();
  };
  let revision = commit('sheets/styles.css', '.sheet { --agentic-dashboard-top-inset: 0px }');
  checkChangedDesignStyles({ ...options, revision });
  revision = commit('extra.css', ':root { --agentic-control-border-width: 5px }');
  assert.throws(() => checkChangedDesignStyles({ ...options, revision }), /redeclares centrally owned .* in extra\.css/u);
  const inherited = revision;
  revision = commit('extra.css', ':root { --agentic-control-border-width: 6px }');
  const moved = { ...options, base: inherited, revision };
  const message = /redeclares centrally owned .* in extra\.css/u;
  // The newly added override remains discoverable even when a later candidate edits it.
  assert.throws(() => checkChangedDesignStyles({ ...moved, base: options.base }), message);
});

test('owner gate checks unlisted styles and rejects substituted delivered CSS', t => {
  const git = (root, args) => execFileSync('git', ['-C', root, ...args]);
  const repo = dcRepo(t, { 'unlisted.css': '.report { display: grid }' });
  const commit = (path, content) => {
    writeFileSync(join(repo.path, path), content);
    git(repo.path, ['add', path]);
    git(repo.path, ['commit', '-qm', 'candidate']);
    return git(repo.path, ['rev-parse', 'HEAD']).toString().trim();
  };
  const options = {repository: 'github.com/huijoohwee/agentic-sheets', root: repo.path, base: repo.head, git,
    matrix: {consumers: [{repository: 'github.com/huijoohwee/agentic-sheets', kind: 'vendored-pin'}]}};
  let revision = commit('unlisted.css', ':root { --agentic-row-height: 40px }');
  assert.throws(() => checkChangedDesignStyles({...options, revision}), /row-height.*unlisted\.css/u);
  const delivered = 'design/toolbar.css';
  mkdirSync(join(repo.path, 'design'));
  revision = commit(delivered, ':root { --agentic-row-height: 40px }');
  const projectionOptions = {...options, matrix: {
    designSystemOwner: 'github.com/huijoohwee/agentic-design-system', consumers: [{
      repository: 'github.com/huijoohwee/agentic-sheets', kind: 'vendored-pin',
      deliveredCss: {'design/toolbar.css': 'site/toolbar.css'} }]}, revision};
  assert.throws(() => checkChangedDesignStyles({...projectionOptions, ownerAssets: []}), /altered Design System projection/u);
  const blob = git(repo.path, ['rev-parse', revision + ':' + delivered]).toString().trim();
  const ownerAssets = [['agentic-design-system', 'site/toolbar.css', blob]];
  checkChangedDesignStyles({...projectionOptions, base: revision, ownerAssets});
  assert.throws(() => checkChangedDesignStyles({...projectionOptions, base: revision, ownerAssets: []}),
    /altered Design System projection/u);
});

test('shared theme requires the owner import and rejects inherited local declarations', t => {
  const git = (root, args) => execFileSync('git', ['-C', root, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  const specifier = 'agentic-design-system/graph-theme.css';
  const repo = dcRepo(t, { 'index.css': `@import '${specifier}';\n` });
  const options = { repository: 'github.com/huijoohwee/agentic-graph', root: repo.path, base: repo.head,
    git, matrix: { consumers: [{ repository: 'github.com/huijoohwee/agentic-graph', kind: 'installed-package',
      sharedTheme: { path: 'index.css', specifier } }] } };
  const commit = (file, content) => {
    writeFileSync(join(repo.path, file), content);
    git(repo.path, ['add', file]);
    git(repo.path, ['commit', '-qm', 'candidate']);
    return git(repo.path, ['rev-parse', 'HEAD']).toString().trim();
  };
  checkChangedDesignStyles({ ...options, revision: repo.head });
  let revision = commit('extra.css', ':root { --agentic-theme-accent: red }');
  assert.throws(() => checkChangedDesignStyles({ ...options, revision }), /redeclares centrally owned --agentic-theme-accent in extra\.css/u);
  revision = commit('extra.css', '.local { color: inherit }');
  revision = commit('index.css', '/* @import "agentic-design-system/graph-theme.css"; */');
  assert.throws(() => checkChangedDesignStyles({ ...options, revision }), /must import agentic-design-system\/graph-theme\.css once/u);
});

test('relative shared theme imports require an enrolled owner projection', t => {
  const matrix = JSON.parse(readFileSync(new URL('../catalog/design-consumer-matrix.json', import.meta.url)));
  const commerce = matrix.consumers.find(entry => entry.repository.endsWith('/agentic-commerce-os'));
  validateMatrix(matrix);
  delete commerce.deliveredCss['public/local-first/graph-theme.css'];
  assert.throws(() => validateMatrix(matrix), /shared theme binding/u);
  const repo = dcRepo(t, { 'workspace.css': '@import "./graph-theme.css";\n' });
  const options = { repository: 'github.com/huijoohwee/agentic-commerce-os', root: repo.path, base: repo.head,
    git: (root, args) => execFileSync('git', ['-C', root, ...args], { stdio: ['ignore', 'pipe', 'pipe'] }),
    matrix: { consumers: [{ repository: 'github.com/huijoohwee/agentic-commerce-os', kind: 'vendored-pin',
      sharedTheme: { path: 'workspace.css', specifier: './graph-theme.css' } }] } };
  checkChangedDesignStyles({ ...options, revision: repo.head });
  writeFileSync(join(repo.path, 'workspace.css'), '/* @import "./graph-theme.css"; */');
  runGit(repo.path, 'add', 'workspace.css');
  runGit(repo.path, 'commit', '-qm', 'remove import');
  assert.throws(() => checkChangedDesignStyles({ ...options, revision: runGit(repo.path, 'rev-parse', 'HEAD') }),
    /must import .\/graph-theme\.css once/u);
});

test('registered styles reject inherited shared token declarations', t => {
  const repo = dcRepo(t, { 'styles.css': ':root { --agentic-row-height: 24px }' });
  const options = { repository: 'github.com/huijoohwee/agentic-base', root: repo.path, base: repo.head,
    git: (root, args) => execFileSync('git', ['-C', root, ...args], { stdio: ['ignore', 'pipe', 'pipe'] }),
    matrix: { consumers: [{ repository: 'github.com/huijoohwee/agentic-base', kind: 'installed-package',
      ownedStylesheets: ['styles.css'] }] } };
  assert.throws(() => checkChangedDesignStyles({ ...options, revision: repo.head }),
    /redeclares centrally owned --agentic-row-height in styles\.css/u);
});

test('UsageNotes rejects consumer renderers and visual forks even outside registered stylesheets', t => {
  const git = (root, args) => execFileSync('git', ['-C', root, ...args]);
  const check = (files, repository = 'github.com/huijoohwee/product', ownerAssets = []) => {
    const repo = dcRepo(t, files);
    checkChangedDesignStyles({ repository, root: repo.path, revision: repo.head, base: repo.head,
      git, ownerAssets, matrix: { designSystemOwner: 'github.com/huijoohwee/agentic-design-system',
        consumers: [{ repository: 'github.com/huijoohwee/agentic-commerce-os', kind: 'vendored-pin',
          deliveredCss: { 'public/agentic-design-system/registry.css': 'site/registry.css' } }] } });
  };
  check({ 'entry.tsx': "import { UsageNotes } from 'agentic-design-system/react/usage-notes'; const ui = <UsageNotes name='x' content='y' />",
    'native.js': "import { createUsageNotes } from 'agentic-design-system/usage-notes'; cell.append(createUsageNotes(options))",
    'host.css': "@import 'agentic-design-system/usage-notes.css'; .host { display: block }" });
  for (const [file, source] of Object.entries({
    'fork.jsx': 'export function UsageNotes() { return null }',
    'copy.js': 'const createUsageNotes = () => {}',
    'style.css': '.host .agentic-usage-notes-card > p { margin: 10px }',
    'legacy.scss': '.registry-fold { display: none }',
    'shell.tsx': '<UsageNotes name="x" className="variant" />',
    'host.vue': '<button class="agentic-usage-notes-trigger" />',
  })) assert.throws(() => check({ [file]: source }), /UsageNotes/u);
  const projection = { 'public/agentic-design-system/usage-notes.js': 'export function createUsageNotes() {}',
    'public/agentic-design-system/registry.css': '.registry {}' };
  const commerce = 'github.com/huijoohwee/agentic-commerce-os';
  assert.throws(() => check(projection, commerce), /unverified UsageNotes/u);
  const oid = execFileSync('git', ['hash-object', '--stdin'], { input: Object.values(projection)[0], encoding: 'utf8' }).trim();
  const css = execFileSync('git', ['hash-object', '--stdin'], { input: '.registry {}', encoding: 'utf8' }).trim();
  const owned = [['agentic-design-system', 'site/usage-notes.js', oid], ['agentic-design-system', 'site/registry.css', css]];
  check(projection, commerce, owned);

  // The owner's catalog previews the component in another file, which Commerce copies as it is.
  const preview = 'const usageNotes = () => createUsageNotes(options);', folder = 'public/agentic-design-system/';
  const previewed = execFileSync('git', ['hash-object', '--stdin'], { input: preview, encoding: 'utf8' }).trim();
  const catalog = [...owned, ['agentic-design-system', 'site/registry-previews.js', previewed]];
  check({ ...projection, [folder + 'registry-previews.js']: preview }, commerce, catalog);
  for (const [files, repository, assets] of [
    [{ [folder + 'registry-previews.js']: preview + ' // edited' }, commerce, catalog],
    [{ [folder + 'renamed.js']: preview }, commerce, catalog],
    [{ 'public/other/registry-previews.js': preview }, commerce, catalog],
    [{ [folder + 'registry-previews.js']: preview }, commerce, owned],
    [{ [folder + 'registry-previews.js']: preview }, commerce, [...owned, ['agentic-base', 'site/registry-previews.js', previewed]]],
    [{ [folder + 'registry-previews.js']: preview }, 'github.com/huijoohwee/product', catalog],
  ]) assert.throws(() => check({ ...(repository === commerce ? projection : {}), ...files }, repository, assets),
    /without local variants or overrides/u, Object.keys(files)[0]);
});
