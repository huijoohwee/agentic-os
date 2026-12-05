import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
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

test('web-app skill ships in npm pack, copies standalone cleanly and resolves via fleet discovery', t => {
  const directory = mkdtempSync(join(tmpdir(), 'agentic-os-web-app-skill-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  const packed = JSON.parse(execFileSync('npm', ['pack', '--json', '--dry-run', '--ignore-scripts'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 60_000,
    maxBuffer: 500_000,
    env: { ...process.env, npm_config_audit: 'false', npm_config_fund: 'false' },
  }))[0];
  assert.ok(packed.files.some(entry => entry.path === skillRelPath), 'missing skills/web-app/SKILL.md in tarball');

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

  const logs = [];
  const code = runCapabilityCli(['--query=web-app', '--kind=skill'], {
    log: line => logs.push(line),
    error: line => assert.fail(line),
  });
  assert.equal(code, 0);
  assert.ok(JSON.parse(logs[0]).entries.some(entry => entry.id === 'web-app-skill'));

  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const committedHasSkill = execFileSync('git', ['ls-tree', head, '--', skillRelPath], {
    cwd: root,
    encoding: 'utf8',
  }).trim();
  if (committedHasSkill) {
    const resolved = resolveCapability(policy, {
      capabilityId: 'web-app-skill',
      root,
      revision: head,
      includeContent: true,
    });
    assert.equal(resolved.authority, false);
    assert.equal(resolved.executable, false);
    assert.equal(resolved.content, text);
  }
});
