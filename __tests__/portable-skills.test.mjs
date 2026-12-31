import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REFUSALS, TRANSITIONS, transition } from '../src/lane-state.mjs';
import { readinessClaims } from '../src/readiness-proof.mjs';
import { loadCatalog, readPortableAgent } from '../bin/agentic-os-invocation.mjs';
import { validateCommandArguments } from '../bin/agentic-os-argv.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sharedSkills = ['accounting-review', 'build-prd-core', 'build-prd-product', 'code-review', 'web-app'];
const skills = ['canvas', 'customizations', 'esp-idf', 'lifecycle', 'orchestration', 'software-forensics', 'trading', ...sharedSkills];
const forbiddenTermsPattern = new RegExp(
  ['https?:', '//'].join('') + '|' + ['', 'Users', ''].join('/') + '|\\b' + ['TO', 'DO'].join('') + '\\b|\\b' + ['np', 'x'].join('') + '\\b',
  'iu',
);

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
      ['doctor', 'lane', 'check', 'land', 'release:common', 'end', 'reap']);
    for (const [, script, args = ''] of examples) {
      assert.ok(Object.hasOwn(scripts, script), 'unregistered script ' + script);
      if (script === 'check') continue; // The repository test runner has its own command grammar.
      const cli = scripts[script].match(/^node bin\/agentic-os\.mjs ([\w-]+)(?: (.*))?$/u);
      assert.ok(cli, 'missing CLI binding for ' + script);
      const fixed = cli[2]?.split(/\s+/u).filter(Boolean) ?? [];
      const argv = args.replaceAll('<lane>', 'agent/device/sample').replaceAll('<sha>', 'a'.repeat(40));
      assert.equal(validateCommandArguments(cli[1], [...fixed, ...(argv ? argv.split(' ') : [])]), null, script + ' ' + args);
    }
    const local = [...text.matchAll(/`airvio ([\w-]+) ([^`]+)`/gu)];
    assert.deepEqual(local.map(([, command]) => command), ['status', 'start', 'land', 'approve']);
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

test('software-forensics-skill covers interactive verification, shared-owner reuse, and neutral budgets', () => {
  const skill = readFileSync(join(root, 'skills/software-forensics/SKILL.md'), 'utf8');
  const fleet = JSON.parse(readFileSync(join(root, 'catalog/fleet-ownership.json'), 'utf8'));
  const siblingNames = fleet.repositories.map(({ id }) => id.split('/').at(-1)).filter(name => name !== 'agentic-os');
  function verify(text) {
    assert.ok(Buffer.byteLength(text, 'utf8') < 8_192, 'skill exceeds 8,192-byte budget');
    const lines = text.trimEnd().split('\n');
    assert.ok(lines.length < 160, 'skill must stay strictly below 160 lines');
    for (const line of lines) assert.ok([...line].length <= 120, 'oversized skill line');
    const frontmatter = text.match(/^---\nname: software-forensics\ndescription: >-\n((?:  .+\n)+)---\n/u);
    assert.ok(frontmatter, 'missing software-forensics frontmatter');
    const description = frontmatter[1].trim().replace(/\s+/gu, ' ');
    assert.ok(description.length > 0 && description.length <= 1024);
    assert.deepEqual(readinessClaims(text), []);
    for (const name of siblingNames) assert.equal(text.toLowerCase().includes(name.toLowerCase()), false, name);
    assert.doesNotMatch(text, forbiddenTermsPattern);
    assert.deepEqual([...text.matchAll(/^## (.+)$/gmu)].map(match => match[1]), [
      'Establish scope and evidence identity',
      'Observe application behavior',
      'External-reference mode',
      'Trace repository structure',
      'Map shared-owner reuse',
      'Inspect native binaries as data',
      'Write the dossier',
      'Publish reviewed static source evidence',
    ]);
    for (const phrase of [
      'viewport breakpoints', 'pointer', 'drag', '`Tab`', '`Escape`', 'arrow keys',
      'theme', 'offline', 'degraded-renderer', 'spec-versus-runtime drift', '`REF-A`',
      'shared-owner', 'duplicate, conflicting, or overriding',
      'independent source, licence, attribution', 'field allowlist and consent', 'withheld and output counts',
    ]) assert.ok(text.includes(phrase), phrase);
    assert.deepEqual([...text.matchAll(/^- `([\w-]+)`:/gmu)].map(match => match[1]),
      ['reuse', 'extend-owner', 'consumer-only', 'defer']);
    const bundle = text.match(/`agentic-os source-evidence ([^`]+)`/u)?.[1]?.replace(/\s+/gu, ' ');
    assert.ok(bundle, 'missing source-evidence bundle command');
    const bundleArgs = bundle.replaceAll('<relative-scope>', 'src').replaceAll('<stable-id>', 'sample')
      .replaceAll('<label>', 'Sample').replaceAll('<empty-directory>', 'out').split(' ');
    assert.equal(validateCommandArguments('source-evidence', bundleArgs), null);
    for (const argv of [
      ['map', '--path=.'],
      ['search', '--path=.', '--query=owner'],
      ['read', '--path=SKILL.md', `--sha256=${'a'.repeat(64)}`],
    ]) assert.equal(validateCommandArguments('context', argv), null);
  }
  verify(skill);
  assert.throws(() => verify(skill.replace('`extend-owner`:', '`fork-owner`:')), /extend-owner/u);
  assert.throws(() => verify(skill.replace('--output=<empty-directory>', '--unknown=<dir>')), /AssertionError/u);
});

test('the Claude plugin starts its server from any folder', () => {
  const servers = rel => JSON.parse(readFileSync(join(root, rel), 'utf8')).mcpServers;
  const plugin = servers('.claude-plugin/plugin.json'), project = servers('.mcp.json');
  // Claude also loads the root .mcp.json. The same name lets the plugin's entry replace it.
  assert.deepEqual(Object.keys(plugin), Object.keys(project));
  const { command, args } = plugin['agentic-os'], [script, ...flags] = project['agentic-os'].args;
  assert.deepEqual(args, ['${CLAUDE_PLUGIN_ROOT}/' + script, ...flags]);
  const hello = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'install-check', version: '1' } } };
  const run = spawnSync(command === 'node' ? process.execPath : command, args.map(arg => arg.replace('${CLAUDE_PLUGIN_ROOT}', root)),
    { cwd: tmpdir(), input: `${JSON.stringify(hello)}\n`, encoding: 'utf8', timeout: 20_000 });
  assert.ok(run.stdout, run.stderr);
  assert.equal(JSON.parse(run.stdout.split('\n', 1)[0]).result.serverInfo.name, 'agentic-os');
});

test('customizations and orchestration skills enforce neutral progressive-disclosure contracts', () => {
  const fleet = JSON.parse(readFileSync(join(root, 'catalog/fleet-ownership.json'), 'utf8'));
  const siblingNames = fleet.repositories.map(({ id }) => id.split('/').at(-1)).filter(name => name !== 'agentic-os');
  const contracts = [
    {
      slug: 'customizations',
      sections: [
        'Select the customization boundary',
        'Enforce context, retrieval, and state economy',
        'Migrate, audit, and verify safely',
      ],
      references: [
        'references/authoring-and-packaging.md',
        'references/mcp-plugins.md',
        'references/migration-and-governance.md',
      ],
      entryPhrases: [
        'authority: false', 'Rules', 'Skills', 'Bundles', 'Hooks', 'MCP servers',
        '--profile', 'ToolAnnotations',
        'llms.txt', 'Discover -> Confirm -> Write -> Verify', '.bak', 'transcript.jsonl',
      ],
      referencePhrases: [
        'PreToolUse', 'PostToolUse', 'continuationActive', 'Streamable HTTP', '0600',
        'readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint',
        'Allow: POST, OPTIONS', '/healthz', 'server.json', '.claude-plugin/plugin.json', '.cursor-plugin/plugin.json', '.mcp.json',
        'metadata', 'annotations', 'state', 'contents: read', 'branch: create | update | delete', 'workflow: dispatch | read',
      ],
    },
    {
      slug: 'orchestration',
      sections: [
        'Select the coordination mode',
        'Partition scope, cost and authority',
        'Observe, verify and settle',
      ],
      references: [
        'references/peer-coordination.md',
        'references/deterministic-workflows.md',
        'references/scheduled-runs.md',
      ],
      entryPhrases: [
        'authority: false', 'serial single-agent execution', 'Disjoint write sets',
        'Workspace isolation', 'since: lastReadSeq', '#seq', '`1` read-only verifier per `2–4` authors',
      ],
      referencePhrases: [
        'Coordinator never edits or builds', 'as_of_seq', 'phase(name)', 'agent(prompt, schema, role, workspace)',
        'parallel(items, fn)', 'pipeline(items, fn)', 'CRON_TZ=', 'concurrency = 1', 'enabled: false',
      ],
    },
  ];
  function verifySkill({ slug, sections, references, entryPhrases, referencePhrases }, entryOverride = null) {
    const entry = entryOverride ?? readFileSync(join(root, `skills/${slug}/SKILL.md`), 'utf8');
    const frontmatter = entry.match(new RegExp(`^---\\nname: ${slug}\\ndescription: ([^\\n]+)\\n---\\n`, 'u'));
    assert.ok(frontmatter && frontmatter[1].trim().length <= 1024, `invalid ${slug} frontmatter`);
    assert.deepEqual([...entry.matchAll(/^## (.+)$/gmu)].map(match => match[1]), sections, slug);
    const linked = [...entry.matchAll(/\[[^\]]+\]\(([^)]+)\)/gu)].map(match => match[1]);
    assert.deepEqual(linked, references, `${slug} reference links`);
    for (const phrase of entryPhrases) assert.ok(entry.includes(phrase), `${slug}: ${phrase}`);
    const refTexts = references.map(ref => readFileSync(join(root, `skills/${slug}/${ref}`), 'utf8'));
    for (const [index, text] of [entry, ...refTexts].entries()) {
      assert.ok(Buffer.byteLength(text, 'utf8') < 8_192, `${slug} byte budget`);
      const lines = text.trimEnd().split('\n');
      assert.ok(lines.length <= 120, `${slug} line budget`);
      for (const line of lines) assert.ok([...line].length <= 120, `${slug} line width`);
      if (index > 0) assert.match(text, /^# [^\n]+\n/u, `${slug} reference H1`);
      assert.deepEqual(readinessClaims(text), []);
      for (const name of siblingNames) assert.equal(text.toLowerCase().includes(name.toLowerCase()), false, name);
      assert.doesNotMatch(text, forbiddenTermsPattern);
    }
    const combinedRefs = refTexts.join('\n');
    for (const phrase of referencePhrases) assert.ok(combinedRefs.includes(phrase), `${slug} ref: ${phrase}`);
  }
  for (const contract of contracts) {
    verifySkill(contract);
    assert.throws(() => verifySkill(contract, readFileSync(join(root, `skills/${contract.slug}/SKILL.md`), 'utf8')
      .replace('authority: false', 'authority: true')), /authority/u);
  }
});

test('the offline package export and standalone skill resolve without repository or SDK dependencies', t => {
  const pins = Object.fromEntries(readdirSync(join(root, 'catalog/portable-skill-pins')).map(name =>
    [name.replace(/\.json$/u, ''), JSON.parse(readFileSync(join(root, 'catalog/portable-skill-pins', name), 'utf8'))]));
  assert.deepEqual(Object.keys(pins).sort(), sharedSkills);
  for (const [id, pin] of Object.entries(pins)) {
    assert.equal(pin.repository, 'github.com/huijoohwee/agentic-skills');
    assert.equal(pin.path, `skills/${id}/SKILL.md`);
    assert.equal(pin.compatibilityPath, `skills/${id}/portable/SKILL.md`);
  }
  assert.equal(pins['code-review'].revision, 'a1c6ffb327e533e56443fa7c4788a4ccb2ac87ff');
  assert.equal(pins['code-review'].sha256, '29adc9082762cad484eb314c8f64ff6990eec4fcb4301ebdd7fc70558e33b21e');
  assert.match(execFileSync(process.execPath, [join(root, 'scripts/project-portable-skill.mjs'), '--check'], { encoding: 'utf8' }),
    /^Verified offline: accounting-review, build-prd-core, build-prd-product, code-review, web-app\./u);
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
    const entry = sharedSkills.includes(skill)
      ? `skills/${skill}/portable/SKILL.md`
      : `skills/${skill}/SKILL.md`;
    const resolved = run(process.execPath, ['--input-type=module', '-e',
      `console.log(import.meta.resolve("agentic-os/${entry}"))`]).trim();
    const skillPath = fileURLToPath(resolved);
    assert.equal(realpathSync(skillPath), join(installed, entry));
    assert.deepEqual(readFileSync(skillPath), readFileSync(join(root, entry)));

    // Distribute just the skill directory, outside the package and any repository checkout.
    const standalone = join(realpathSync(directory), `standalone-${skill}`);
    cpSync(join(installed, `skills/${skill}`), standalone, { recursive: true });
    standalones.push({ skill, standalone, entry: relative(join(installed, `skills/${skill}`), skillPath) });
  }
  const cli = join(installed, 'bin/agentic-os.mjs');
  const invoke = (verb, id) => JSON.parse(run(process.execPath, [cli, '/skill.' + verb, '#read-only', '@skill:' + id]));
  const defaultDiscovery = JSON.parse(run(process.execPath, [cli, '/skill.discover']));
  assert.equal(defaultDiscovery.ok, true);
  assert.equal(defaultDiscovery.authority, false);
  assert.deepEqual(defaultDiscovery.descriptors.map(descriptor => descriptor.id), [...sharedSkills, 'trading'].sort());
  assert.ok(defaultDiscovery.descriptors.every(descriptor => !Object.hasOwn(descriptor, 'content')));
  const discovered = invoke('discover', 'trading');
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
  for (const id of sharedSkills) {
    const pin = pins[id], metadata = invoke('discover', id), shared = invoke('load', id);
    assert.equal(metadata.content, undefined);
    assert.equal(metadata.descriptor.owner, pin.repository);
    assert.equal(metadata.descriptor.revision, pin.revision);
    assert.equal(metadata.descriptor.digest, 'sha256:' + pin.sha256);
    assert.deepEqual(shared.descriptor, metadata.descriptor);
    assert.equal(createHash('sha256').update(shared.content).digest('hex'), pin.sha256);
    const declared = shared.content.match(/^description: (.+)$/mu)[1];
    assert.equal(declared.startsWith('"') ? JSON.parse(declared) : declared, shared.descriptor.description);
    assert.ok(shared.costRecords.every(record => record.promptTokens === 0 && record.completionTokens === 0 && record.estimatedCostUsd === 0));

    const pinPath = join(installed, `catalog/portable-skill-pins/${id}.json`), pinBytes = readFileSync(pinPath);
    writeFileSync(pinPath, JSON.stringify({ ...pin, revision: 'f'.repeat(40) }));
    assert.throws(() => invoke('load', id), unavailable('skill-pin-mismatch'));
    writeFileSync(pinPath, pinBytes);
    const file = join(installed, pin.compatibilityPath);
    writeFileSync(file, 'changed');
    assert.throws(() => invoke('load', id), unavailable('skill-digest-mismatch'));
    rmSync(file);
    assert.throws(() => invoke('load', id), unavailable('skill-source-unavailable'));
  }
  const sourceFile = join(installed, 'skills/trading/SKILL.md');
  writeFileSync(sourceFile, 'changed');
  assert.throws(() => invoke('load', 'trading'), unavailable('skill-digest-mismatch'));
  rmSync(sourceFile);
  assert.throws(() => invoke('load', 'trading'), unavailable('skill-source-unavailable'));
  assert.deepEqual(invoke('discover', 'trading'), discovered);
  rmSync(join(directory, 'node_modules'), { recursive: true, force: true });

  for (const { skill, standalone, entry } of standalones) {
    const pending = [join(standalone, entry)], visited = new Set();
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

test('portable agent projection is exact, packaged, indexed, and selected only on demand', () => {
  const pin = JSON.parse(readFileSync(join(root, 'catalog/portable-agent-pins/code-reviewer.json'), 'utf8'));
  const body = readFileSync(join(root, pin.compatibilityPath));
  const index = readFileSync(join(root, 'runtime/agents/docs/SKILLS.md'), 'utf8');
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(pin.sha256, createHash('sha256').update(body).digest('hex'));
  assert.ok(Buffer.byteLength(body) < 8_192);
  assert.match(index, new RegExp(`${pin.id}[\\s\\S]*${pin.revision}`, 'u'));
  assert.ok(pkg.exports['./skills/code-reviewer/AGENT.md']);
  assert.equal(execFileSync(process.execPath, ['scripts/project-portable-agent.mjs', '--check'], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).includes('Verified code-reviewer agent projection'), true);
  const discovered = readPortableAgent('discover', null);
  assert.equal(discovered.descriptors[0].id, 'code-reviewer');
  assert.equal(discovered.content, undefined);
});

test('canvas skill routes sketch work and exports every reference it links', () => {
  const skill = readFileSync(join(root, 'skills/canvas/SKILL.md'), 'utf8');
  const description = skill.match(/^description: (.+)$/mu)[1];
  for (const term of ['editable sketches', 'trace', 'screenshot', 'whiteboard', 'diagram', 'draw']) assert.ok(description.includes(term), term);
  const linked = [...new Set([...skill.matchAll(/\]\((references\/[\w-]+\.md)\)/gu)].map(match => match[1]))].sort();
  assert.deepEqual(linked, readdirSync(join(root, 'skills/canvas/references')).map(name => 'references/' + name).sort());
  const { exports } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  for (const path of linked) assert.equal(exports['./skills/canvas/' + path], './skills/canvas/' + path);
});
