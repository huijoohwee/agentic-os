import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REFUSALS, TRANSITIONS, transition } from '../src/lane-state.mjs';
import { loadCatalog } from '../bin/agentic-os-invocation.mjs';
import { validateCommandArguments } from '../bin/agentic-os-argv.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const skills = ['canvas', 'lifecycle', 'trading'];

test('lifecycle-skill follows the executable stages, commands and typed refusals', () => {
  const skill = readFileSync(join(root, 'skills/lifecycle/SKILL.md'), 'utf8');
  const commands = new Set(loadCatalog().entries.filter(entry => entry.kind === 'command').map(entry => entry.token));
  const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts;
  const stages = [...new Set(TRANSITIONS.map(row => row.event))];
  const ready = { baseFetched: true, laneCommits: 1, pushed: true, predecessorExact: true,
    descendant: true, destinationAbsent: true, integrationProof: 'ancestor', providerObservationComplete: true,
    handoffPolicySatisfied: true, queueEnabled: true, queuePolicySatisfied: true, requiredChecksSatisfied: true,
    mergeGroupSupported: true, laneHeadSha: 'head', providerReceipt: { ok: true, testedProtectedOrdering: true, headSha: 'head' } };
  const faults = [{ baseFetched: false }, { onCanonicalBranch: true }, { dirtyTracked: true }, { laneCommits: 0 },
    { pushed: false }, { predecessorExact: false }, { descendant: false }, { destinationAbsent: false },
    { queueEnabled: false }, { providerReceipt: null }, { integrationProof: null }];
  const refusals = text => [...new Set(text.match(/\bblocked-[\w-]+/gu) ?? [])].sort();
  function verify(text) {
    assert.ok(text.trimEnd().split('\n').length <= 120, 'skill exceeds 120 lines');
    const named = [...text.matchAll(/`(\/[^\s`]+)`/gu)].map(match => match[1]);
    for (const token of named) assert.ok(commands.has(token), 'unregistered command ' + token);
    assert.deepEqual(named, ['/doctor', '/lane', '/status', '/checks', '/land', '/queue.show', '/reap']);
    const examples = [...text.matchAll(/`npm run ([\w:-]+)(?: -- ([^`]*))?`/gu)];
    assert.deepEqual(examples.map(([, script]) => script),
      ['doctor', 'lane', 'check', 'land', 'release:common', 'release:common', 'reap']);
    for (const [, script, args = ''] of examples) {
      assert.ok(Object.hasOwn(scripts, script), 'unregistered script ' + script);
      if (script === 'check') continue; // The repository test runner has its own command grammar.
      const cli = scripts[script].match(/^node bin\/agentic-os\.mjs ([\w-]+)$/u);
      assert.ok(cli, 'missing CLI binding for ' + script);
      const argv = args.replaceAll('<lane>', 'agent/device/sample').replaceAll('<sha>', 'a'.repeat(40));
      assert.equal(validateCommandArguments(cli[1], argv ? argv.split(' ') : []), null, script + ' ' + args);
    }
    const local = [...text.matchAll(/`airvio ([\w-]+) ([^`]+)`/gu)];
    assert.deepEqual(local.map(([, command]) => command), ['status', 'start', 'land', 'approve', 'integrate', 'finish']);
    for (const [, command, args] of local) {
      const argv = args.replaceAll('<lane>', 'agent/device/sample').replaceAll('<sha>', 'a'.repeat(40)).split(' ');
      assert.equal(validateCommandArguments(command, argv), null, command);
    }
    const sections = text.split(/^## /mu).slice(1);
    assert.deepEqual(sections.map(section => section.match(/^[^\n]*\(`(\w+)`\)$/mu)?.[1]), stages);
    for (const [index, event] of stages.entries()) {
      const { from } = TRANSITIONS.find(row => row.event === event);
      assert.equal(transition(from, event, ready).ok, true);
      const expected = faults.map(fault => transition(from, event, { ...ready, ...fault }).reason).filter(Boolean);
      assert.deepEqual(refusals(sections[index]), [...new Set(expected)].sort(), event);
    }
    assert.deepEqual(refusals(text), Object.values(REFUSALS).sort());
  }
  verify(skill);
  assert.throws(() => verify(skill.replace('/land', '/publish-typo')), /unregistered command \/publish-typo/u);
  assert.throws(() => verify(skill.replace('blocked-no-commits', 'blocked-dirty')), /publish/u);
});

test('the offline package export and standalone skill resolve without repository or SDK dependencies', t => {
  const directory = mkdtempSync(join(tmpdir(), 'agentic-os-skill-consumer-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const run = (command, args, cwd = directory) => execFileSync(command, args, {
    cwd, encoding: 'utf8', timeout: 60_000, maxBuffer: 500_000,
    env: { ...process.env, npm_config_audit: 'false', npm_config_fund: 'false' },
  });
  const packed = JSON.parse(run('npm', ['pack', '--json', '--ignore-scripts',
    '--pack-destination', directory], root))[0];
  writeFileSync(join(directory, 'package.json'), '{"private":true,"type":"module"}\n');
  run('npm', ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
    join(directory, packed.filename)]);
  const installed = realpathSync(join(directory, 'node_modules/agentic-os'));
  const manifest = JSON.parse(readFileSync(join(installed, 'package.json')));
  assert.deepEqual(manifest.dependencies, {});

  const standalones = [];
  for (const skill of skills) {
    const entry = `skills/${skill}/SKILL.md`;
    const resolved = run(process.execPath, ['--input-type=module', '-e',
      `console.log(import.meta.resolve("agentic-os/${entry}"))`]).trim();
    const skillPath = fileURLToPath(resolved);
    assert.equal(realpathSync(skillPath), join(installed, entry));
    assert.deepEqual(readFileSync(skillPath), readFileSync(join(root, entry)));

    // Distribute just the skill directory, outside the package and any repository checkout.
    const standalone = join(realpathSync(directory), `standalone-${skill}`);
    cpSync(join(installed, `skills/${skill}`), standalone, { recursive: true });
    standalones.push({ skill, standalone });
  }
  const cli = join(installed, 'bin/agentic-os.mjs');
  const invoke = (verb, id) => JSON.parse(run(process.execPath, [cli, '/skill.' + verb, '#read-only', '@skill:' + id]));
  const discovered = invoke('discover', 'trading');
  assert.deepEqual(JSON.parse(run(process.execPath, [cli, '/skill.discover'])), discovered);
  const loaded = invoke('load', 'trading');
  assert.equal(discovered.ok, true);
  assert.equal(discovered.authority, false);
  assert.equal(discovered.content, undefined);
  assert.deepEqual(loaded.descriptor, discovered.descriptor);
  const { name, description, id, digest, source } = discovered.descriptor;
  assert.equal(id, name);
  assert.equal(source, 'skill/trading');
  assert.equal(digest, 'sha256:' + createHash('sha256').update(loaded.content).digest('hex'));
  assert.deepEqual(loaded.content.split('\n').slice(0, 4), ['---', 'name: ' + name, 'description: ' + description, '---']);
  assert.ok(description.length <= 1024 && !/[\r\n]/u.test(description));
  assert.ok(Buffer.byteLength(loaded.content) <= 8191);
  assert.ok(loaded.content.split('\n').length < 500);
  assert.equal(loaded.authority, false);
  for (const capability of ['watchlist', 'indicator presets', 'depth and tape', 'market/limit/stop',
    'single domain guard', 'journal CSV', 'Strategy experiments', 'prediction records', 'dispatch authority', 'UNSUPPORTED'])
    assert.ok(loaded.content.includes(capability), capability);
  assert.match(description, /provider-neutral API\/MCP/u);
  assert.match(loaded.content, /API and MCP must share the same domain admission,/u);
  assert.match(loaded.content, /never forward incoming tokens/u);
  assert.doesNotMatch(loaded.content, /https?:\/\/|\/Users\/|\bTODO\b|\bnpx\b/iu);
  assert.deepEqual([...loaded.content.matchAll(/^## (.+)$/gmu)].map(match => match[1]), [
    'Establish the boundary', 'Verify a read-only workflow', 'Install and package native instructions',
    'Bind collaboration and paper rehearsal', 'Schedule, deliver and observe', 'Regress, restore and report',
  ]);
  assert.deepEqual([...loaded.content.matchAll(/^- (EV-\d+):/gmu)].map(match => match[1]),
    ['EV-01', 'EV-02', 'EV-03', 'EV-04']);
  assert.ok(loaded.costRecords.every(record => record.promptTokens === 0 && record.completionTokens === 0 && record.estimatedCostUsd === 0));
  const unavailable = code => error => error.status === 1 && JSON.parse(error.stdout).code === code;
  assert.throws(() => invoke('load', '../other'), unavailable('skill-unavailable'));
  const sourceFile = join(installed, 'skills/trading/SKILL.md');
  writeFileSync(sourceFile, 'changed');
  assert.throws(() => invoke('load', 'trading'), unavailable('skill-digest-mismatch'));
  rmSync(sourceFile);
  assert.throws(() => invoke('load', 'trading'), unavailable('skill-source-unavailable'));
  assert.deepEqual(invoke('discover', 'trading'), discovered);
  rmSync(join(directory, 'node_modules'), { recursive: true, force: true });

  for (const { skill, standalone } of standalones) {
    const pending = [join(standalone, 'SKILL.md')], visited = new Set();
    while (pending.length) {
      const path = realpathSync(pending.pop());
      if (visited.has(path)) continue;
      visited.add(path);
      const text = readFileSync(path, 'utf8');
      assert.ok(Buffer.byteLength(text) < 8_192, `unbounded selected resource: ${path}`);
      for (const [, href] of text.matchAll(/\[[^\]]+\]\(([^)]+)\)/gu)) {
        if (/^https:\/\//u.test(href)) continue;
        const target = realpathSync(resolve(join(path, '..'), href.split('#')[0]));
        assert.ok(!relative(standalone, target).startsWith('..'), `external resource: ${href}`);
        assert.ok(readFileSync(target).length > 0, `empty resource: ${href}`);
        pending.push(target);
      }
    }
    const prefix = `skills/${skill}/`;
    const packaged = packed.files.map(file => file.path)
      .filter(path => path.startsWith(prefix) && path.endsWith('.md'))
      .map(path => path.slice(prefix.length)).sort();
    assert.deepEqual([...visited].map(path => relative(standalone, path)).sort(), packaged,
      `every packaged instruction resource must be reachable from the standalone entrypoint: ${skill}`);
  }
});
