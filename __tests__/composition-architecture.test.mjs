import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { observeCompositionRuntime } from '../bin/composition-runtime-check.mjs';
import { auditPinAge, compositionPins, MAX_RELEASE_BEHIND, requireReleasePins } from '../scripts/fleet-pin-age.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const GUIDE_LINK = 'guides/TECH-STACK.md';
const GUIDE_PATH = path.join(ROOT, GUIDE_LINK);
const README_PATH = path.join(ROOT, 'README.md');
const WRITE_SCOPE = Object.freeze([
  GUIDE_LINK,
  'catalog/composition-source-lock.json',
  'bin/composition-git.mjs',
  'bin/composition-admission-probe.mjs',
  'bin/composition-deployment-topology.mjs',
  'bin/composition-source-lock.mjs',
  'bin/composition-runtime-check.mjs',
  '__tests__/composition-architecture.test.mjs',
  '__tests__/composition-deployment-topology.test.mjs',
  '__tests__/composition-runtime-check.test.mjs',
]);
function read(file) { return readFileSync(file, 'utf8'); }

test('pin-age covers each composition owner, retaining exact tree and artifact bindings', () => {
  const pins = compositionPins('github.com/huijoohwee/agentic-os', file => read(path.join(ROOT, file)));
  const lock = JSON.parse(read(path.join(ROOT, 'catalog/composition-source-lock.json')));
  assert.deepEqual(pins.map(pin => pin.owner), Object.values(lock.owners).map(row => 'github.com/' + row.repository));
  for (const pin of pins) {
    const name = pin.owner.split('/').at(-1);
    assert.equal(pin.revision, lock.owners[name].revision);
    assert.equal(pin.tree, lock.owners[name].tree);
    assert.deepEqual(pin.sources, Object.values(lock.artifacts).filter(row => row.owner === name).map(row => row.path));
  }
  assert.deepEqual(compositionPins('github.com/fixture/consumer', () => assert.fail()), []);
  assert.throws(() => compositionPins('github.com/huijoohwee/agentic-os', () => '{}'), /invalid.*source-lock/u);
});

test('pin-age lists unrelated commits, refuses changed sources and bounds age only at release', t => {
  const repo = mkdtempSync(path.join(tmpdir(), 'fleet-pin-age-'));
  t.after(() => rmSync(repo, {recursive: true, force: true}));
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false',
    '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], {cwd: repo, encoding: 'utf8'}).trim();
  git('init', '-q');
  const owner = 'github.com/fixture/owner', rootFor = () => repo;
  git('remote', 'add', 'origin', 'https://' + owner + '.git');
  writeFileSync(path.join(repo, 'contract'), 'original\n');
  git('add', 'contract'); git('commit', '-qm', 'contract');
  const revision = git('rev-parse', 'HEAD');
  const pin = {owner, revision, path: 'pin.json', capability: 'fixture', sources: ['contract'],
    tree: git('rev-parse', 'HEAD^{tree}'), blobs: {contract: git('rev-parse', 'HEAD:contract')}};
  const protect = () => git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  protect();
  assert.deepEqual(auditPinAge([pin], rootFor), []);
  git('commit', '--allow-empty', '-qm', 'unrelated'); protect();
  const [behind] = auditPinAge([pin], rootFor);
  assert.equal(behind.commitsBehind, 1);
  assert.deepEqual(behind.changedSources, []);
  assert.doesNotThrow(() => requireReleasePins([{...behind, commitsBehind: MAX_RELEASE_BEHIND}]));
  assert.throws(() => requireReleasePins([{...behind, commitsBehind: MAX_RELEASE_BEHIND + 1}]), /129 behind/u);
  writeFileSync(path.join(repo, 'contract'), 'new contract\n');
  git('commit', '-qam', 'contract changes'); protect();
  const changed = auditPinAge([pin], rootFor);
  assert.deepEqual(changed[0].changedSources, ['contract']);
  assert.equal(changed[0].commitsBehind, 2);
  assert.throws(() => requireReleasePins(changed), /pin.json.*2 behind.*changed contract/u);
  assert.throws(() => auditPinAge([{...pin, tree: '0'.repeat(40)}], rootFor), /locked tree mismatch/u);
  assert.throws(() => auditPinAge([{...pin, owner: owner + '-other'}], rootFor), /owner checkout mismatch/u);
  git('update-ref', 'refs/remotes/origin/main', revision);
  assert.throws(() => auditPinAge([{...pin, revision: git('rev-parse', 'HEAD')}], rootFor), /outside protected history/u);
});
test('composition architecture is discoverable and every authored artifact is bounded', () => {
  const readme = read(README_PATH), guide = read(GUIDE_PATH);
  assert.match(readme, new RegExp(`\\[tech stack\\]\\(${GUIDE_LINK}\\)`));
  assert.ok(statSync(GUIDE_PATH).isFile());
  for (const file of WRITE_SCOPE) {
    const source = read(path.join(ROOT, file));
    assert.ok(Buffer.byteLength(source) < 500_000, file);
    assert.ok(source.split('\n').length - 1 < 600, file);
  }
  for (const removed of ['guides/COMPOSITION-ARCHITECTURE.md', 'bin/composition-marketplace-probe.mjs',
    'bin/composition-module-loader.mjs', 'bin/composition-probe-sandbox.mjs']) {
    assert.equal(existsSync(path.join(ROOT, removed)), false, removed);
  }
  assert.equal(read(path.join(ROOT, GUIDE_LINK)), guide);
});

test('document binds imported evidence without turning it into runtime proof', () => {
  const guide = read(GUIDE_PATH);
  for (const evidence of [
    'sha256:5e646e3afce86c05415c3f2545282603f3e58d77440382c6ab3fb5dc78e39418',
    'sha256:4abee8d5d6aafcc71919d95e222b2d3dea6ebd4fe3cd6d115a361d32009b7a7e',
    '99dd3d18d573c2ccf7616e29dad15aad94359b84',
    '3c597227dbb1101a2d5d75cb83a8496e22357a0e',
    '9ba90b95bcde38db9f25f6b945ba66cfd264e735',
    'd5323bc35a62cf2dace300990d5ee0db228897d8',
    '499296c7830ca62f30a6b6ac4181474e2511bae9',
  ]) assert.ok(guide.includes(evidence), evidence);
  assert.match(guide, /version: "1\.6\.4"/);
  for (const role of ['prd', 'tad', 'adr', 'mvp', 'gtm']) {
    assert.ok(guide.includes(`${role}_revision: "1.6.4"`), `${role} shares the authored revision`);
  }
  assert.match(guide, /execution_gate: "static-source-observation-authorized"/);
  assert.match(guide, /local_rung: "dev-proven"/);
  assert.match(guide, /delivered_rung: "undocumented"/);
});

test('document keeps agentic-os as SSOT without migrating runtime owners', () => {
  const guide = read(GUIDE_PATH), readme = read(README_PATH);
  assert.match(guide, /`agentic-os` is the lifecycle\/orchestration, admission-vocabulary, and composition source-lock SSOT/);
  assert.match(guide, /ACOS, Commerce, and Graph remain separate runtime, state, and deployment owners/);
  assert.match(guide, /does not physically migrate any of those repositories or their deployable assets into `agentic-os`/);
  assert.match(guide, /No repository, deployable asset, or state is physically migrated/);
  assert.match(readme, /`agentic-graph`/);
  assert.doesNotMatch(`${readme}\n${guide}`, /AgenticGraph|agenticgraph|\bKG(?:_|\b)/i);
  assert.doesNotMatch(guide, /Mercur/i);
});

test('versioned project has one Graph owner and retired OS planning variants stay absent', () => {
  const routing = read(path.join(ROOT, 'guides/artifacts-prd-tad-adr-mvp-gtm.md'));
  assert.match(routing, /github\.com\/huijoohwee\/agentic-graph\/blob\/.+\/docs\/documents\/agentic-graph-versioned-project-prd-tad-adr-mvp-gtm\.md/);
  assert.match(routing, /doc_type: "Reference"/);
  assert.doesNotMatch(routing, /^(?:continuity_id|prd_revision|tad_revision|adr_revision|mvp_revision|gtm_revision):/m);
  for (const file of ['artifacts-reference-implementation.md', 'artifacts-implementation-handoff.md']) {
    assert.equal(existsSync(path.join(ROOT, 'guides', file)), false, `retired product owner: ${file}`);
  }
  for (const directory of ['src', 'runtime', 'bin']) {
    const files = readdirSync(path.join(ROOT, directory), { recursive: true });
    assert.deepEqual(files.filter(file => /(?:^|\/)workspace-project[^/]*\.(?:[cm]?js|tsx?)$/u.test(file)), [],
      `${directory} must not add another versioned-project runtime owner`);
  }
});

test('central evidence is static, exact, and explicitly non-executing', () => {
  const guide = read(GUIDE_PATH);
  assert.match(guide, /every pass-contributing source read to its exact `HEAD` blob/);
  assert.match(guide, /provider and consumer canonical admission fixtures byte-for-byte/);
  assert.match(guide, /tracked Commerce topology manifest and digest/);
  assert.match(guide, /never imports, evaluates, spawns, or otherwise executes sibling candidate code/);
  for (const field of ['sourceInterfaceContractsReady', 'sourceCandidateReviewReady',
    'candidateCodeExecuted', 'ownerSuiteEvidenceObserved', 'protectedOwnerEvidenceObserved',
    'productionRuntimeReady']) assert.ok(guide.includes(`\`${field}\``), field);
  assert.match(guide, /Protected integration, authenticated\s+release authority, required secrets, nonzero operator x402 payee, Cloudflare activation\/readback/);
});

test('source lock has exact owner and artifact vocabulary', () => {
  const lock = JSON.parse(read(path.join(ROOT, 'catalog/composition-source-lock.json')));
  assert.equal(lock.schema, 'agentic-os/composition-source-lock/v2');
  assert.deepEqual(Object.keys(lock.owners).sort(), [
    'agentic-canvas-os', 'agentic-commerce-os', 'agentic-graph',
  ]);
  assert.deepEqual(Object.keys(lock.artifacts).sort(), [
    'admissionConsumerContract', 'admissionProviderContract', 'admissionSharedFixture',
    'marketplaceConsumerAuthoringHeaders',
    'marketplaceConsumerContract', 'marketplaceConsumerResponse', 'marketplaceProviderContract',
    'marketplaceProviderResponse', 'topologyManifest',
  ]);
  assert.equal(lock.artifacts.marketplaceConsumerResponse.blob,
    lock.artifacts.marketplaceProviderResponse.blob);
  assert.equal(lock.topology.manifestPath, 'config/production-core-services.json');
  assert.equal(lock.topology.manifestBlob, lock.artifacts.topologyManifest.blob);
  assert.match(lock.topology.manifestSha256, /^[0-9a-f]{64}$/u);
});

test('observer source has no sibling evaluation path and uses the trusted Git root', () => {
  const combined = ['bin/composition-admission-probe.mjs',
    'bin/composition-deployment-topology.mjs', 'bin/composition-source-lock.mjs',
    'bin/composition-runtime-check.mjs'].map(file => read(path.join(ROOT, file))).join('\n');
  assert.doesNotMatch(combined, /withContainedModules|runCompositionMarketplaceProbe|node:vm/);
  assert.doesNotMatch(combined, /\bimport\s*\(/);
  assert.match(combined, /candidateCodeExecuted: false/);
  const git = read(path.join(ROOT, 'bin/composition-git.mjs'));
  assert.match(git, /\['\/usr\/bin\/git', '\/bin\/git'\]/);
  assert.match(git, /GIT_CONFIG_NOSYSTEM/);
  assert.doesNotMatch(git, /execFileSync\(['"]git['"]/);
});

test('required decisions, RAOs, VCCs, and owner controllers remain explicit', () => {
  const guide = read(GUIDE_PATH);
  for (const section of ['## Division of Work', 'Diagram COMP-1', 'Diagram TOP-1',
    '## Cross-repository acceptance contract', '### Runtime RAO', '## Known gaps']) {
    assert.ok(guide.includes(section), section);
  }
  for (let index = 1; index <= 9; index += 1) assert.ok(guide.includes(`### DR-${index}`));
  for (let index = 1; index <= 10; index += 1) {
    assert.ok(guide.includes(`RAO-RUNTIME-${String(index).padStart(2, '0')}`));
  }
  for (const vcc of ['VCC-RUNTIME-OWNERSHIP-01', 'VCC-RUNTIME-AUTHORITY-02',
    'VCC-RUNTIME-X402-03']) {
    const rows = guide.split('\n').filter(line => line.startsWith('|') && line.includes(vcc));
    assert(rows.some(line => /Unsatisfied/.test(line)), vcc);
  }
  assert.match(guide, /ACOS uses its own protected production controller/);
  assert.match(guide, /Commerce separately seals its tracked `config\/production-core-services\.json`/);
  assert.match(guide, /No composed repository may add an external agent-orchestration SDK/);
  assert.match(guide, /Demand validation remains separately pending and does not block technical runtime implementation/);
});

test('native observer rejects execution from a different agentic-os checkout root', () => {
  const base = path.join(ROOT, '__definitely_missing_composition_root__');
  const report = observeCompositionRuntime({ roots: {
    'agentic-os': base, 'agentic-canvas-os': `${base}-acos`,
    'agentic-graph': `${base}-graph`, 'agentic-commerce-os': `${base}-commerce`,
  } });
  assert.equal(report.observationMode, 'native');
  assert.equal(report.sourceCandidateReviewReady, false);
  assert.equal(report.productionRuntimeReady, false);
  assert(report.findings.some(item => item.component === 'agentic-os'
    && item.code === 'component_root_unreadable'));
});
