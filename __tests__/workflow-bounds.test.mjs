import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkChangedDesignStyles } from '../lib/design-token-overrides.mjs';
import { createRepositoryProfile } from '../src/governance.mjs';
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

// The design gate that each product's own CI runs (lib/design-token-overrides.mjs).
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

test('each product keeps to its registered way of using the Design System', t => {
  const repository = 'github.com/huijoohwee/product', git = (root, args) => execFileSync('git', ['-C', root, ...args]);
  const check = (files, consumer, ownerAssets = []) => {
    const repo = dcRepo(t, files);
    checkChangedDesignStyles({ repository, root: repo.path, revision: repo.head, base: repo.head, git, ownerAssets,
      matrix: { designSystemOwner: 'github.com/huijoohwee/agentic-design-system', consumers: [{ repository, ...consumer }] } });
  };
  const core = { 'src/core.mjs': 'export {}' }, headless = { kind: 'headless' };
  check(core, headless);
  assert.throws(() => check({ ...core, 'web/page.html': '<main></main>' }, headless), /browser surface in web\/page\.html/u);

  const indirect = { kind: 'indirect', consumptionPath: 'web/build.mjs', consumptionMarker: 'views/v1' };
  check({ 'web/build.mjs': "const schema = 'views/v1'" }, indirect);
  assert.throws(() => check({ 'web/build.mjs': "const schema = 'other'" }, indirect), /must consume views\/v1/u);

  const source = 'site/ui-intent-palette.json', projection = 'ui/ui-intent-palette.json', derivation = 'ui/tokens.ts';
  const palette = '{"intents":{"primary":"text-blue-600"}}', derived = "import palette from './ui-intent-palette.json'";
  const blob = execFileSync('git', ['hash-object', '--stdin'], { input: palette, encoding: 'utf8' }).trim();
  const intents = (bytes, code) => check({ [projection]: bytes, [derivation]: code }, { kind: 'vendored-pin', intentPalette: {
    ownerPath: source, projectionPath: projection, derivationPath: derivation, forbiddenLiteral: 'text-blue-600' } }, [['agentic-design-system', source, blob]]);
  intents(palette, derived);
  assert.throws(() => intents('{"intents":{}}', derived), /altered the central intent palette/u);
  assert.throws(() => intents(palette, 'export {}'), /must derive its intents/u);
  assert.throws(() => intents(palette, derived + "; const primary = 'text-blue-600'"), /must derive its intents/u);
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

test('a relative shared theme import counts, and a commented one does not', t => {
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
