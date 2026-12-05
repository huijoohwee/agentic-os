import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

test('published-surface: inspect the actual archive and preserve source exports', t => {
  const root = resolve(import.meta.dirname, '..'), temp = mkdtempSync(join(tmpdir(), 'surface-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const source = JSON.parse(readFileSync(join(root, 'package.json')));
  const [pack] = JSON.parse(execFileSync(process.execPath, ['--no-warnings', '--experimental-vm-modules',
    'scripts/pack-pipeline.mjs', '--destination=' + temp], { cwd: root, timeout: 60_000 }));
  const archive = join(temp, pack.filename);
  execFileSync('tar', ['-xzf', archive, '-C', temp]);
  const read = file => readFileSync(join(temp, 'package', file));
  const manifest = JSON.parse(read('package.json'));
  assert.equal(manifest.name, 'airvio');
  const skill = './skills/lifecycle/SKILL.md';
  assert.equal(manifest.exports[skill], skill);
  assert.deepEqual(read(skill), readFileSync(join(root, skill)));
  assert.ok(pack.size < 500_000, 'packed distribution exceeds its 500 kB budget');
  assert.ok(Object.keys(manifest.exports).length <= 12);
  assert.deepEqual(Object.keys(manifest.bin), ['airvio']);
  for (const file of Object.values(manifest.exports)) assert.ok(existsSync(join(temp, 'package', file)));
  const sourceFiles = Object.values(source.exports).flatMap(target => typeof target === 'string' ? [target] : Object.values(target));
  for (const file of sourceFiles) assert.ok(existsSync(resolve(root, file)), file);
  const fleet = JSON.parse(readFileSync(join(root, 'catalog/fleet-ownership.json')));
  const forbidden = new Set(fleet.repositories.flatMap(({ id }) => id.split('/').slice(1)));
  forbidden.delete(source.name);
  assert.deepEqual(read('LICENSE'), readFileSync(join(root, 'LICENSE')));
  const account = source.referenceImplementation.harness.split('/')[0];
  assert.equal(read('LICENSE').toString().split(account).length, 2);
  const licenseText = read('LICENSE').toString().replace(account, '').toLowerCase();
  for (const term of forbidden) assert.equal(licenseText.includes(term.toLowerCase()), false, term);
  for (const { path } of pack.files) {
    assert.doesNotMatch(path, /(?:^|\/)(?:__tests__|test|tests|fixtures)\/|\.(?:test|spec)\.[cm]?js$/u);
    if (path === 'LICENSE') continue;
    const bytes = (path + '\n' + read(path)).toLowerCase();
    for (const term of forbidden) assert.equal(bytes.includes(term.toLowerCase()), false, path + ': ' + term);
  }
});

test('published-surface: npm pack tarball ships all relative imports and runs capabilities CLI and MCP', async t => {
  const root = resolve(import.meta.dirname, '..'), temp = mkdtempSync(join(tmpdir(), 'os-pack-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const [pack] = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', temp], { cwd: root, timeout: 60_000 }));
  execFileSync('tar', ['-xzf', join(temp, pack.filename), '-C', temp]);
  const pkgRoot = join(temp, 'package');
  const cliDiscovery = JSON.parse(execFileSync(process.execPath, [
    join(pkgRoot, 'bin/agentic-os.mjs'), 'capabilities', '--query=google maps',
  ], { cwd: temp, encoding: 'utf8', timeout: 15_000 }));
  assert.equal(cliDiscovery.schema, 'agentic-os/capability-discovery/v1');
  assert.equal(cliDiscovery.authority, false);
  assert.equal(cliDiscovery.executable, false);
  assert.ok(cliDiscovery.entries.some(entry => entry.id === 'google-maps-mcp-connector'));
  assert.ok(cliDiscovery.entries.some(entry => entry.id === 'geo-maps-mcp'));
  const mcpReply = await new Promise((resolveReply, rejectReply) => {
    const child = spawn(process.execPath, [join(pkgRoot, 'bin/agentic-os-mcp.mjs')], { cwd: temp, stdio: ['pipe', 'pipe', 'pipe'] });
    let buf = '';
    child.stdout.on('data', chunk => {
      buf += chunk.toString('utf8');
      if (buf.includes('\n')) { child.stdin.end(); resolveReply(JSON.parse(buf.trim())); }
    });
    child.on('error', rejectReply);
    child.stdin.write(JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: {
        _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} },
        name: 'capabilities',
        arguments: { query: 'google maps', limit: 10 },
      },
    }) + '\n');
  });
  assert.equal(mcpReply.result.isError, false);
  assert.equal(JSON.parse(mcpReply.result.structuredContent.stdout).schema, 'agentic-os/capability-discovery/v1');
});
