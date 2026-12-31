import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fallbackDecision, installEntry, launchAgentXml } from '../scripts/local-owner-publisher.mjs';

test('local publication only follows the hosted owner publication failure', () => {
  const run = (status, conclusion, event = 'schedule') => ({ status, conclusion, event });
  const jobs = [{ name: 'refresh', steps: [{
    name: 'Acquire the existing publisher for the owner repository', conclusion: 'failure',
  }] }];
  assert.equal(fallbackDecision([run('completed', 'failure')], jobs), 'local-publish');
  assert.equal(fallbackDecision([run('in_progress', '')], jobs), 'hosted-running');
  assert.equal(fallbackDecision([run('completed', 'success')], jobs), 'hosted-healthy');
  assert.equal(fallbackDecision([run('completed', 'failure')], []), 'hosted-failure-needs-review');
  assert.equal(fallbackDecision([run('completed', 'failure', 'pull_request')], jobs), 'no-hosted-observation');
});

test('launch agent runs the existing entry point and escapes paths', () => {
  const xml = launchAgentXml('/node', '/a & b/runner.mjs', '/bin', '/logs/<run>');
  assert.match(xml, /\/a &amp; b\/runner\.mjs/u);
  assert.match(xml, /\/logs\/&lt;run&gt;/u);
  assert.match(xml, /<string>run<\/string>/u);
});

test('installation deploys exact source bytes and skips unchanged updates', t => {
  const root = mkdtempSync(join(tmpdir(), 'owner-entry-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = join(root, 'source'), target = join(root, 'installed');
  writeFileSync(source, 'first');
  assert.equal(installEntry(source, target), true);
  assert.equal(installEntry(source, target), false);
  writeFileSync(source, 'second');
  assert.equal(installEntry(source, target), true);
  assert.equal(readFileSync(target, 'utf8'), 'second');
});
