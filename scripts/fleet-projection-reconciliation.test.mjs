import test from 'node:test';
import assert from 'node:assert/strict';
import { sheetCopyEnrollments } from './prepare-sheets-pin-projection.mjs';
import { findPublisherCandidate } from './publish-consumer-pin.mjs';

test('enroll only Sheets copies matching the selected owner source', () => {
  const assets = [['agentic-sheets', 'sheets/csv.mjs', 'abc']];
  const copies = [{ path: 'sheets/dist/csv.mjs', source: 'sheets/csv.mjs', blob: 'abc', sourceBlob: 'abc' }];
  assert.deepEqual(sheetCopyEnrollments({}, assets, copies), {
    'sheets/dist/csv.mjs': { owner: 'agentic-sheets', source: 'sheets/csv.mjs' },
  });
  assert.deepEqual(sheetCopyEnrollments({}, assets, [{ ...copies[0], blob: 'different' }]), {});
  assert.deepEqual(sheetCopyEnrollments({}, assets, [{ ...copies[0], sourceBlob: 'different' }]), {});
  assert.throws(() => sheetCopyEnrollments({ 'sheets/dist/csv.mjs': { owner: 'other' } }, assets, copies), /Conflicting/);
});

test('pin candidates recognize both existing and tree-qualified branches', () => {
  const pull = { number: 1, user: { login: 'publisher[bot]' }, base: { ref: 'main' },
    head: { ref: '', sha: 'a'.repeat(40), repo: { full_name: 'owner/repo' } } };
  for (const suffix of ['', '-cccccccccccc']) {
    pull.head.ref = `agent/pin-aaaaaaaaaaaa-bbbbbbbbbbbb${suffix}/agentic-os-pin`;
    assert.equal(findPublisherCandidate([pull], 'owner/repo', 'publisher'), pull);
  }
});
