import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverCapabilities, resolveCapability, runCapabilityCli } from '../bin/agentic-os-fleet.mjs';
import {
  CONTRACT_PROOF_SCHEMA,
  LIVE_PROOF_MAX_AGE_MS,
  PROOF_KINDS,
  readinessClaims,
} from '../src/readiness-proof.mjs';

export const READINESS_PROOF = Object.freeze({
  schema: CONTRACT_PROOF_SCHEMA,
  claims: ['sha256:8cd1bd5fe8880326a1ea1c36134b6c0f6c3b9458e1ee6f612dff54e8d377acab'],
});

const root = fileURLToPath(new URL('../', import.meta.url));
const skillRelPath = 'skills/web-app/SKILL.md';

test('the documented proof kinds and freshness bound are executable policy', () => {
  assert.deepEqual(PROOF_KINDS, ['live-provider', 'contract', 'doc-parse', 'none']);
  assert.equal(LIVE_PROOF_MAX_AGE_MS, 30 * 24 * 60 * 60 * 1000);
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
  assert.ok(pkg.files.includes('docs'));
  assert.ok(pkg.files.includes('__tests__'));
  assert.ok(pkg.files.includes('skills'));
  assert.equal(pkg.exports['./skills/web-app/SKILL.md'], './skills/web-app/SKILL.md');
});

test('web-app portable skill satisfies strict byte, line, frontmatter, neutrality and proof budgets', () => {
  const bytes = readFileSync(join(root, skillRelPath));
  assert.ok(bytes.byteLength > 0 && bytes.byteLength < 6_000, `unexpected byte size: ${bytes.byteLength}`);
  const text = bytes.toString('utf8');
  assert.equal(text.includes('\r'), false, 'CR line endings are forbidden');
  assert.equal(text.endsWith('\n'), true, 'trailing LF is required');

  const lines = text.split('\n');
  assert.ok(lines.length <= 100, `skill exceeds 100 lines: ${lines.length}`);
  for (const [index, line] of lines.entries()) {
    assert.ok([...line].length <= 120, `line ${index + 1} exceeds 120 chars (${[...line].length})`);
  }

  assert.equal(lines[0], '---');
  assert.equal(lines[1], 'name: web-app');
  assert.match(lines[2], /^description: \S.+$/u);
  assert.ok(lines[2].slice('description: '.length).length <= 1024);
  assert.equal(lines[3], '---');

  assert.doesNotMatch(text, /https?:\/\/|\/Users\/|\bTODO\b|\bnpx\b/iu);
  assert.deepEqual(readinessClaims(text), []);

  for (const requiredTerm of [
    'dependencies: {}',
    'agentic-design-system',
    'assertAnnotationTargets(document)',
    'agentic-os/content-security-policy',
    'agentic-gateway',
    'transfer/browser-files',
    'transfer/copied-page',
    'transfer/record-export',
    'display_override',
    'window-controls-overlay',
    'maskable',
    'Service Worker',
    'Range',
    'reserve(effect)',
    'launchQueue',
    'file_handlers',
    'share_target',
    'protocol_handlers',
    'getManagedConfiguration',
    'desynchronized: true',
    '44px',
    'Escape',
    'X-Agentic-Dev-Revision',
  ]) {
    assert.ok(text.includes(requiredTerm), `missing required contract term: ${requiredTerm}`);
  }
});

test('web-app skill copies standalone cleanly and resolves via fleet discovery in git-free runtimes', t => {
  const directory = mkdtempSync(join(tmpdir(), 'agentic-os-web-app-skill-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  const standalone = join(realpathSync(directory), 'standalone-web-app');
  cpSync(join(root, 'skills/web-app'), standalone, { recursive: true });
  const text = readFileSync(join(standalone, 'SKILL.md'), 'utf8');
  for (const [, href] of text.matchAll(/\[[^\]]+\]\(([^)]+)\)/gu)) {
    const target = realpathSync(resolve(standalone, href.split('#')[0]));
    assert.ok(!relative(standalone, target).startsWith('..'), `external resource: ${href}`);
  }

  const policy = JSON.parse(readFileSync(join(root, 'catalog/fleet-ownership.json'), 'utf8'));
  const webSkillHit = discoverCapabilities(policy, { query: 'pwa launchqueue service worker', kind: 'skill' });
  assert.equal(webSkillHit.authority, false);
  assert.equal(webSkillHit.executable, false);
  assert.deepEqual(webSkillHit.entries.map(entry => entry.id), ['web-app-skill']);
  assert.equal(webSkillHit.entries[0]?.path, skillRelPath);

  const transferHit = discoverCapabilities(policy, { query: 'browser transfer launchqueue', kind: 'contract' });
  assert.deepEqual(transferHit.entries.map(entry => entry.id), ['gateway-browser-transfer']);
  assert.equal(transferHit.entries[0]?.path, 'transfer/browser-files.mjs');

  const gatewayWebApp = discoverCapabilities(policy, { query: 'web app manifest multi-input', kind: 'contract' });
  assert.deepEqual(gatewayWebApp.entries.map(entry => entry.id), ['gateway-web-app']);
  assert.equal(gatewayWebApp.entries[0]?.path, 'connectors/web-app-manifest.mjs');
  assert.equal(realpathSync(fileURLToPath(import.meta.resolve('agentic-os/skills/web-app/SKILL.md'))),
    realpathSync(join(root, skillRelPath)));

  const logs = [];
  const code = runCapabilityCli(['--query=web-app', '--kind=skill'], {
    log: line => logs.push(line),
    error: line => assert.fail(line),
  });
  assert.equal(code, 0);
  assert.ok(JSON.parse(logs[0]).entries.some(entry => entry.id === 'web-app-skill'));

  const fixture = join(realpathSync(directory), 'owner-fixture');
  mkdirSync(join(fixture, 'skills/web-app'), { recursive: true });
  writeFileSync(join(fixture, skillRelPath), text);
  const git = (...args) => {
    const result = spawnSync('git', args, {
      cwd: fixture,
      encoding: 'utf8',
      env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' },
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  git('init', '-q');
  git('config', 'user.name', 'Skill Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  git('config', 'core.hooksPath', '/dev/null');
  git('config', 'commit.gpgsign', 'false');
  git('remote', 'add', 'origin', 'https://github.com/huijoohwee/agentic-os.git');
  git('add', skillRelPath);
  git('commit', '-qm', 'skill');
  const resolved = resolveCapability(policy, {
    capabilityId: 'web-app-skill',
    root: fixture,
    revision: git('rev-parse', 'HEAD'),
    includeContent: true,
  });
  assert.equal(resolved.authority, false);
  assert.equal(resolved.executable, false);
  assert.equal(resolved.content, text);
});
