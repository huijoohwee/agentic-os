import test from 'node:test';
import assert from 'node:assert/strict';
import { planConsumerPin } from '../scripts/promote-consumer-pin.mjs';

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

test('drift in owner bytes and runtime-action parity blocks promotion', () => {
  assert.throws(() => planConsumerPin({ ...fixture(), blob: () => current }), /Refresh content\/view.js/u);
  const broken = fixture();
  broken.workflows[workflow] = broken.workflows[workflow].replace(current, target);
  assert.throws(() => planConsumerPin(broken), /action pins must agree/u);
  assert.deepEqual(planConsumerPin({ ...fixture(), target: current }), { changed: false, target: current });
});
