import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  catalogDigest, loadCatalog, readPortableAgent, readPortableSkill, validateCatalog,
} from '../bin/agentic-os-invocation.mjs';
import { validateCommandArguments } from '../bin/agentic-os-argv.mjs';
import { handleRequest, MODERN_VERSION, resolveProfileTools, toolArguments } from '../src/mcp-server.mjs';

const cli = fileURLToPath(new URL('../bin/agentic-os.mjs', import.meta.url));
const run = (...args) => execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
test('accounting discovery exposes one shared procedure and never grants ledger access', () => {
  for (const query of ['accounting', 'bank reconciliation', 'bookkeeping', 'invoice']) {
    const result = readPortableSkill('discover', null, query);
    assert.deepEqual(result.descriptors.map(item => item.id), ['accounting-review']);
    assert.equal(result.descriptors[0].owner, 'github.com/huijoohwee/agentic-skills');
    assert.equal(result.content, undefined);
    assert.deepEqual(result.grants, []);
  }
  const loaded = readPortableSkill('load', 'accounting-review');
  assert.equal(loaded.authority, false);
  assert.match(loaded.content, /read-only report/);
});

const links = [{ agent: 'code-reviewer', skill: 'code-review' }];

test('offline discovery matches all terms, ranks exact IDs, and lists only relevant links', () => {
  const result = readPortableSkill('discover', null, 'REVIEW code review');
  assert.deepEqual(result.descriptors.map(item => item.id), ['code-review']);
  assert.equal(result.scope, 'packaged');
  assert.equal(result.authority, false);
  assert.deepEqual(result.grants, []);
  assert.deepEqual(result.dependencies, links);
  assert.deepEqual(readPortableAgent('discover', 'code-reviewer').dependencies, links);
  assert.deepEqual(readPortableSkill('discover', 'code-review').dependencies, links);
  assert.deepEqual(readPortableSkill('discover', 'trading').dependencies, []);
  assert.equal(readPortableSkill('discover', null, 'build-prd-product').descriptors[0].id, 'build-prd-product');
  assert.deepEqual(readPortableSkill('discover', null, 'buyer PRD').descriptors.map(d => d.id), ['build-prd-product']);
  const missing = readPortableSkill('discover', null, 'review nomatch');
  assert.deepEqual(missing.descriptors, []);
  assert.deepEqual(missing.dependencies, []);
  assert.equal(readPortableSkill('discover', 'review').code, 'skill-unavailable');
  assert.equal(JSON.stringify(result).includes('content'), false);
  assert.equal(result.costRecords[0].estimatedCostUsd, 0);
  assert.deepEqual(JSON.parse(run('/skill.discover', '#read-only', '@query:REVIEW code review')), result);
});

test('catalog rejects unresolved and cross-owner role dependencies even with a matching digest', () => {
  for (const skill of ['missing', 'trading']) {
    const catalog = loadCatalog();
    catalog.entries.find(entry => entry.token === '@agent:').descriptor.skills = [skill];
    catalog.digest = catalogDigest(catalog.entries);
    assert.deepEqual(validateCatalog(catalog), { ok: false,
      findings: [{ code: 'agent-skill-unavailable', agent: 'code-reviewer', skill }] });
  }
});

test('search cannot load, mix selectors or pass unbounded terms through CLI or MCP', () => {
  for (const query of [' ', '???', 'a'.repeat(129), 'line\nbreak', Array.from({length: 13}, (_, i) => i).join(' ')]) {
    assert.equal(readPortableSkill('discover', null, query).code, 'portable-query-invalid');
    assert.ok(validateCommandArguments('skill', ['discover', '--query=' + query]));
    assert.throws(() => toolArguments('skill.discover', { query }));
  }
  assert.equal(readPortableAgent('load', 'code-reviewer', 'code').ok, false);
  for (const [name, args] of [
    ['skill.discover', { skill: 'web-app', query: 'web' }], ['agent.discover', { query: 3 }],
    ['agent.load', { query: 'review' }], ['skill.load', {}], ['skill.load', { skill: '../other' }],
    ['skill.discover', { execute: true }], ['agent.discover', { skill: 'code-review' }],
  ]) assert.throws(() => toolArguments(name, args), error => error.code === -32602);
});

test('MCP routes use the read-only CLI and load only explicitly selected bodies', async () => {
  for (const [name, args] of [
    ['skill.discover', { query: 'review code' }], ['agent.discover', { agent: 'code-reviewer' }],
    ['skill.load', { skill: 'code-review' }], ['agent.load', { agent: 'code-reviewer' }],
  ]) {
    const tool = resolveProfileTools('readOnly').find(t => t.name === name);
    assert.equal(tool.annotations.openWorldHint, false);
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.equal(resolveProfileTools('lifecycle').some(t => t.name === name), false);
    const response = await handleRequest({ jsonrpc: '2.0', method: 'tools/call', id: 1,
      params: { name, arguments: args, _meta: {
        'io.modelcontextprotocol/protocolVersion': MODERN_VERSION,
        'io.modelcontextprotocol/clientInfo': { name: 'tester', version: '1' },
        'io.modelcontextprotocol/clientCapabilities': {},
      } } }, { profile: 'readOnly', runCli: async (argv, options) => {
        assert.equal(options.effectful, false);
        return { exitCode: 0, stdout: run(...argv), stderr: '' };
      } });
    assert.equal(response.result?.isError, false, JSON.stringify(response.error));
    const output = JSON.parse(response.result.structuredContent.stdout);
    assert.equal(output.authority, false);
    if (name.endsWith('.load')) {
      assert.equal(output.descriptor.id, Object.values(args)[0]);
      assert.match(output.content, /^---\nname:/u);
    } else {
      assert.deepEqual(output.dependencies, links);
      assert.equal(output.content, undefined);
    }
  }
});
