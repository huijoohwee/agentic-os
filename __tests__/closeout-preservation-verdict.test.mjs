import assert from 'node:assert/strict';
import test from 'node:test';
import { deriveCloseoutVerdict } from '../bin/agentic-os-completion-status.mjs';

const base = {
  sourceIntegrated: true, canonicalCurrent: true, laneMounted: false,
  laneClean: null, laneHead: true, quarantineProfile: true,
  quarantineObserved: false, deployBound: false, findingCodes: [],
};

test('verified preservation completes source closeout without claiming cleanup', () => {
  for (const laneMounted of [false, true]) {
    const verdict = deriveCloseoutVerdict({ ...base, laneMounted, laneClean: true, preservationObserved: true });
    assert.equal(verdict.missionState, 'source_complete');
    assert.equal(verdict.adlcState, 'complete');
    assert.equal(verdict.retentionState, 'preserved');
    assert.equal(verdict.residueDisposition, 'none');
    assert.equal(verdict.cleanupSatisfied, false);
    assert.equal(verdict.nextAction, null);
  }
});

test('accepted missing-byte recovery retains its cleanup obligation', () => {
  const verdict = deriveCloseoutVerdict({ ...base, recoveryDispositionSatisfied: true });
  assert.equal(verdict.adlcState, 'cleanup_pending');
  assert.equal(verdict.retentionState, 'accepted-recovery');
  assert.equal(verdict.nextAction.id, 'workspace-cleanup');
});

test('preservation leaves delivery and retirement obligations intact', () => {
  const preserved = { ...base, preservationObserved: true };
  const delivery = deriveCloseoutVerdict({ ...preserved, deployBound: true });
  assert.equal(delivery.adlcState, 'delivery_pending');
  assert.equal(delivery.nextAction.id, 'deploy-workflow');
  const retirement = deriveCloseoutVerdict({ ...preserved, providerClaimObserved: true });
  assert.equal(retirement.adlcState, 'retirement_pending');
  assert.equal(retirement.nextAction.id, 'verify-preservation-retirement');
});

test('unaccounted workspace residue still requires cleanup', () => {
  const verdict = deriveCloseoutVerdict({ ...base, laneMounted: true, laneClean: true });
  assert.equal(verdict.adlcState, 'cleanup_pending');
  assert.equal(verdict.nextAction.id, 'release-common-complete');
});
