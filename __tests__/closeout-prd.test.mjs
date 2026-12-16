import test from 'node:test';
import assert from 'node:assert/strict';
import { closeoutPrdBase, verifyCloseoutPrd } from '../lib/dev-release.mjs';

test('END binds its PRD comparison to the exact open PR, lane, and protected base', () => {
  const base = 'a'.repeat(40), head = 'b'.repeat(40), repository = 'owner/repo';
  const pull = { number: 7, state: 'open', head: { sha: head, repo: { full_name: repository } },
    base: { sha: base, ref: 'main', repo: { full_name: repository } } };
  assert.equal(closeoutPrdBase(pull, { repository, protectedBranch: 'main', expectedNumber: 7,
    expectedHead: head, laneBase: base, currentBase: base }), base);
  assert.throws(() => closeoutPrdBase(pull, { repository, protectedBranch: 'main', expectedNumber: 7,
    expectedHead: head, laneBase: 'c'.repeat(40), currentBase: base }),
  { reason: 'blocked-closeout-prd-base' });
});

test('END reads only current PRDs when the original plan path was deleted', () => {
  const baseRevision = 'a'.repeat(40), head = 'b'.repeat(40);
  const guide = 'guides/prd-tad-adr-mvp-gtm-pr-agent-local-review-publisher-plan.md';
  const result = verifyCloseoutPrd({ baseRevision, head, cwd: '.' }, (_cwd, ...args) => {
    if (args[0] === 'diff') {
      assert.ok(args.includes('--diff-filter=ACMRT'));
      return `${guide}\0`;
    }
    assert.equal(args[1], `${head}:${guide}`);
    return 'Shared-skill disposition: no-change — no reusable skill source changed\n';
  });
  assert.deepEqual(result, { path: guide, disposition: 'no-change', detail: 'no reusable skill source changed' });
});
