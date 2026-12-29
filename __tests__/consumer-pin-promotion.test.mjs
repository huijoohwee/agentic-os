import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { planOwnerLockPin, planConsumerPin, promoteConsumerPin } from '../scripts/promote-consumer-pin.mjs';

const current = 'a'.repeat(40), target = 'b'.repeat(40), pin = 'c'.repeat(40), fileHash = 'd'.repeat(40);
const spec = 'https://codeload.github.com/huijoohwee/agentic-os/tar.gz/' + current;
const file = 'content/view.js', workflow = '.github/workflows/ci.yml';
const fixture = () => ({
  manifest: { devDependencies: { 'agentic-os': spec } },
  lock: { packages: { '': { devDependencies: { 'agentic-os': spec } },
    'node_modules/agentic-os': { integrity: 'sha512-test', resolved: spec } } },
  workflows: { [workflow]: 'uses: huijoohwee/agentic-os/.github/actions/owner-reuse@' + current },
  projections: { [file]: { owner: 'design', source: 'view.js', pin: current } },
  catalog: { pins: { design: pin }, assets: [['design', 'view.js', fileHash]] },
  target, blob: () => fileHash,
});

test('plan advances every owner action and refreshes projection metadata only for equal bytes', () => {
  const candidate = planConsumerPin(fixture());
  assert.equal(candidate.changed, true);
  assert.match(candidate.workflows[workflow], new RegExp(target + '$'));
  assert.equal(candidate.projected[file].pin, pin);
});

test('the shared owner and fleet actions advance as one runtime pin', () => {
  const input = fixture();
  const fleet = 'uses: huijoohwee/agentic-os/.github/actions/fleet-reuse@';
  input.workflows[workflow] += '\n' + fleet + current;
  assert.ok(planConsumerPin(input).workflows[workflow].includes(fleet + target));
  input.workflows[workflow] = input.workflows[workflow].replace(fleet + current, fleet + pin);
  assert.throws(() => planConsumerPin(input), /Current owner action pins must agree/u);
});

test('drift in owner bytes and runtime-action parity blocks promotion', () => {
  assert.throws(() => planConsumerPin({ ...fixture(), blob: () => current }), /Refresh content\/view.js/u);
  const broken = fixture();
  broken.workflows[workflow] = broken.workflows[workflow].replace(current, target);
  assert.throws(() => planConsumerPin(broken), /action pins must agree/u);
  assert.deepEqual(planConsumerPin({ ...fixture(), target: current }), { changed: false, target: current });
});

test('owner source pin follows the runtime while preserving other owner pins and formatting', () => {
  const sourcePins = '{\n  "agentic-os": "' + current + '",\n  "agentic-base": "' + current + '"\n}\n';
  const input = { ...fixture(), sourcePins };
  assert.equal(planConsumerPin(input).sourcePinText, sourcePins.replace(current, target));
  assert.throws(() => planConsumerPin({ ...input, sourcePins: sourcePins.replace(current, pin) }), /Source owner pin must agree/u);
});

test('one tracked owner pin file is checked before promotion', t => {
  const root = mkdtempSync(join(tmpdir(), 'consumer-owner-pins-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  const { manifest, lock, catalog } = fixture();
  const release = { target, catalog };
  const commit = files => {
    for (const [name, value] of Object.entries(files)) writeFileSync(join(root, name), JSON.stringify(value));
    git('add', '--all');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'Fixture');
  };
  git('init', '-q');
  mkdirSync(join(root, 'scripts'));
  commit({ 'package.json': manifest, 'package-lock.json': lock, 'owners.json': { 'agentic-os': pin } });
  assert.throws(() => promoteConsumerPin(root, release), /Source owner pin must agree/u);
  commit({ 'scripts/owner-revisions.json': { 'agentic-os': current } });
  assert.throws(() => promoteConsumerPin(root, release), /at most one source owner pin file/u);
});

test('fleet repair accepts only a proven ancestor for each older binding', () => {
  const input = fixture();
  input.workflows[workflow] = input.workflows[workflow].replace(current, pin);
  assert.throws(() => planConsumerPin(input), /must agree/u);
  assert.throws(() => planConsumerPin({ ...input, isProtectedAncestor: value => value === current }), /protected owner ancestry/u);
  const planned = planConsumerPin({ ...input, isProtectedAncestor: value => [current, pin].includes(value) });
  assert.equal(planned.changed, true);
  assert.ok(planned.workflows[workflow].endsWith(target));
});

test('fleet targets include Graph for the central adapter and retain OS ownership', async () => {
  const { fleetPinTargets } = await import('../scripts/publish-consumer-pin.mjs');
  assert.deepEqual(fleetPinTargets({ repositories: [
    { id: 'github.com/another-owner/agentic-base' },
    { id: 'github.com/huijoohwee/agentic-os' },
    { id: 'github.com/huijoohwee/agentic-graph' },
    { id: 'github.com/huijoohwee/agentic-base' },
  ], historical: [{ id: 'github.com/huijoohwee/retired' }] }), ['agentic-graph', 'agentic-base']);
});

test('fleet publisher refuses duplicate, forked and human candidates', async () => {
  const { findPublisherCandidate } = await import('../scripts/publish-consumer-pin.mjs');
  const repository = 'huijoohwee/agentic-base', app = 'agentic-os-pin';
  const candidate = {
    number: 1,
    user: { login: app + '[bot]' },
    head: { ref: 'agent/pin-bbbbbbbbbbbb-aaaaaaaaaaaa/agentic-os-pin', sha: target, repo: { full_name: repository } },
    base: { ref: 'main' },
  };
  assert.equal(findPublisherCandidate([], repository, app), null);
  assert.equal(findPublisherCandidate([candidate], repository, app), candidate);
  const mixedCase = { ...candidate, head: { ...candidate.head, repo: { full_name: 'huijoohwee/GameXR' } } };
  assert.equal(findPublisherCandidate([mixedCase], 'huijoohwee/gamexr', app), mixedCase);
  assert.throws(() => findPublisherCandidate([candidate, { ...candidate, number: 2 }], repository, app), /More than one open/u);
  assert.throws(() => findPublisherCandidate([{ ...candidate, user: { login: 'human' } }], repository, app), /another publisher/u);
  assert.throws(() => findPublisherCandidate([{ ...candidate, head: { ...candidate.head, repo: { full_name: 'fork/agentic-base' } } }], repository, app), /another publisher/u);
});

test('isolated Sheets build transfers only a bounded patch for the same consumer base', async t => {
  const { applySheetsProjection } = await import('../scripts/prepare-sheets-pin-projection.mjs');
  const scratch = mkdtempSync(join(tmpdir(), 'sheets-pin-projection-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: scratch, encoding: 'utf8' });
  const snapshot = 'sheets/invocation-catalog.json';
  mkdirSync(join(scratch, 'sheets'));
  writeFileSync(join(scratch, snapshot), '{}\n');
  writeFileSync(join(scratch, 'package.json'), '{}\n');
  git('init', '-q');
  git('add', snapshot, 'package.json');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', 'Before projection');
  const base = git('rev-parse', 'HEAD').trim();
  writeFileSync(join(scratch, snapshot), '{"revision":"next"}\n');
  const expected = Buffer.from(git('diff', '--binary')).toString('base64');
  writeFileSync(join(scratch, 'package.json'), '{"version":"1.2.3"}\n');
  const unapproved = Buffer.from(git('diff', '--binary')).toString('base64');
  git('restore', '--', snapshot, 'package.json');
  assert.throws(() => applySheetsProjection(scratch, expected, base, target), /stale/u);
  assert.throws(() => applySheetsProjection(scratch, unapproved, base, base), /registered Sheets/u);
  applySheetsProjection(scratch, expected, base, base);
  assert.equal(git('diff', '--cached', '--name-only').trim(), snapshot);
  assert.equal(git('diff', '--cached', '--name-only', '--', 'package.json'), '');
});


test('runtime promotion updates only matching protected release fingerprints', async () => {
  const { reconcileReleaseFingerprints } = await import('../scripts/publish-consumer-pin.mjs');
  const digest = value => createHash('sha256').update(value).digest('hex');
  const before = JSON.stringify({ files: { 'package.json': digest('old pin'), 'other.txt': digest('untouched') } }, null, 2);
  const after = reconcileReleaseFingerprints(before, ['package.json', 'package-lock.json'], () => 'old pin', () => 'new pin');
  assert.equal(after, before.replace(digest('old pin'), digest('new pin')));
  assert.throws(() => reconcileReleaseFingerprints(before, ['package.json'], () => 'drift', () => 'new pin'),
    /already differs from the protected consumer source/u);
});

test('owner lock updates preserve unrelated Git package entries', () => {
  const prior = 'a'.repeat(40), target = 'b'.repeat(40);
  const spec = 'github:huijoohwee/agentic-os#' + prior;
  const archive = 'https://codeload.github.com/huijoohwee/agentic-os/tar.gz/';
  const manifest = JSON.stringify({ devDependencies: { 'agentic-os': spec } });
  const unrelated = { resolved: 'git+ssh://git@github.com/huijoohwee/design.git#' + prior, integrity: 'sha512-old' };
  const lock = { packages: { '': JSON.parse(manifest), 'node_modules/agentic-os': {
    resolved: archive + prior, integrity: 'sha512-old', dev: true }, 'node_modules/design': unrelated } };
  const entry = { resolved: archive + target, integrity: 'sha512-new' };
  const resolved = { packages: { '': {}, 'node_modules/agentic-os': entry } };
  const result = planOwnerLockPin(manifest, JSON.stringify(lock), resolved, target);
  assert.equal(JSON.parse(result.manifest).devDependencies['agentic-os'], archive + target);
  assert.deepEqual(JSON.parse(result.lock).packages['node_modules/design'], unrelated);
  assert.equal(JSON.parse(result.lock).packages['node_modules/agentic-os'].dev, true);
  assert.throws(() => planOwnerLockPin(manifest, JSON.stringify(lock), {
    packages: { ...resolved.packages, 'node_modules/extra': {} },
  }, target), /wider lock resolution/u);
});
