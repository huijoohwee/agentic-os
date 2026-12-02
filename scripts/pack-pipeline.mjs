/** Assemble the registry distribution from the same CLI and its static ESM dependencies. */
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { packagedHookRuntime } from '../bin/agentic-os-hook-runtime.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = JSON.parse(readFileSync(join(root, 'package.json')));
const commands = ['profile', 'setup', 'doctor', 'start', 'land', 'review-preview', 'approve', 'integrate', 'status', 'finish', 'pin'];
const entries = ['bin/agentic-os.mjs', 'bin/agentic-os-profile.mjs', 'bin/agentic-os-auxiliary.mjs',
  'bin/agentic-os-admission.mjs', 'bin/agentic-os-publication.mjs', 'bin/agentic-os-local.mjs', 'bin/agentic-os-hooks.mjs',
  'bin/agentic-os-flight-checks.mjs', 'bin/agentic-os-pin.mjs', 'scripts/check-fleet-reuse.mjs', 'src/queue.mjs', 'lib/review-preview.mjs'];
const args = process.argv.slice(2);
if (args.length > 1 || args[0] && !args[0].startsWith('--destination=')) throw new Error('expected --destination=<existing directory>');
const destination = resolve(args[0]?.slice('--destination='.length) || '.');
const stage = mkdtempSync(join(tmpdir(), 'pipeline-distribution-'));
try {
  const exports = { '.': './src/governance.mjs', './records': './src/governance.mjs',
    './profile': './src/git-repository.mjs', './lane-state': './src/lane-state.mjs',
    './skills/lifecycle/SKILL.md': './skills/lifecycle/SKILL.md' };
  const hook = packagedHookRuntime(resolve(root));
  const pending = [...entries, ...Object.values(exports), ...hook.files.map(file => file.path)];
  const included = new Set();
  while (pending.length) {
    const file = relative(root, resolve(root, pending.pop()));
    if (included.has(file)) continue;
    if (file.startsWith('..') || /(?:^|\/)(?:__tests__|test|node_modules)\//u.test(file)) throw new Error('invalid runtime dependency: ' + file);
    included.add(file);
    const output = join(stage, file);
    mkdirSync(dirname(output), { recursive: true });
    copyFileSync(join(root, file), output);
    if (!/\.m?js$/u.test(file)) continue;
    const module = new vm.SourceTextModule(readFileSync(output, 'utf8'));
    for (const specifier of module.dependencySpecifiers) {
      if (specifier.startsWith('node:')) continue;
      if (!specifier.startsWith('.')) throw new Error('undeclared external runtime dependency: ' + specifier);
      pending.push(join(dirname(file), specifier));
    }
  }
  const bin = 'bin/airvio.mjs';
  writeFileSync(join(stage, bin), '#!/usr/bin/env node\nimport { main } from "./agentic-os.mjs";\n'
    + 'try { process.exitCode = await main(' + JSON.stringify(commands) + '); }\n'
    + 'catch (error) { console.error([error.reason, error.message].filter(Boolean).join(": ")); process.exitCode = 1; }\n');
  chmodSync(join(stage, bin), 0o755);
  writeFileSync(join(stage, 'package.json'), JSON.stringify({ name: 'airvio', version: source.version,
    type: 'module', description: source.description, license: source.license, engines: source.engines,
    bin: { airvio: bin }, exports, hookRuntime: hook.runtimeId }, null, 2));
  mkdirSync(join(stage, 'catalog'));
  writeFileSync(join(stage, 'catalog/fleet-ownership.json'), JSON.stringify({
    schema: 'agentic-os/fleet-ownership-policy/v1', repositories: [], responsibilities: [],
  }));
  copyFileSync(join(root, 'LICENSE'), join(stage, 'LICENSE'));
  const readme = readFileSync(join(root, 'guides/FORK.md'), 'utf8').split('<!-- airvio instructions -->')[1];
  if (!readme) throw new Error('missing published adoption instructions');
  writeFileSync(join(stage, 'README.md'), readme.trim() + '\n');
  const result = execFileSync('npm', ['pack', '--ignore-scripts', '--offline', '--json', '--pack-destination', destination],
    { cwd: stage, encoding: 'utf8' });
  process.stdout.write(result);
} finally { rmSync(stage, { recursive: true, force: true }); }
