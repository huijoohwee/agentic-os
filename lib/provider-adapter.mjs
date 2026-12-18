import * as queue from '../src/queue.mjs';
import { assertOpenReviewUpdate } from '../src/github-provider.mjs';

/**
 * Host-provider seam. Land, doctor and status call a host only through these members, so a second
 * host registers one object with the same shape instead of copying the GitHub one.
 *   observe(input)                 one read-only snapshot: pull request, checks, ruleset, identity, queue
 *   policy(profile)                provider policy the profile selects
 *   blockingReasons(snapshot, p)   reasons the snapshot cannot satisfy policy p
 *   audit(snapshot, profile)       doctor findings for the snapshot
 *   enqueue(ref, options)          merge ordering handoff
 *   assertOpenReviewUpdate(input)  the exact open, unqueued review may be updated
 * The snapshot stays one call: no caller reads its parts separately, so splitting it would add unused methods.
 * shortcut: providerKind in consumer-release-enforcement.mjs still lists the known ids; add a new id there too.
 */
export const PROVIDER_METHODS = Object.freeze(['observe', 'policy', 'blockingReasons', 'audit', 'enqueue', 'assertOpenReviewUpdate']);

const GITHUB = Object.freeze({
  id: 'github', observe: queue.observe, policy: queue.providerPolicy, blockingReasons: queue.providerBlockingReasons,
  audit: queue.audit, enqueue: queue.enqueue, assertOpenReviewUpdate,
});

/** The adapter a committed profile selects, or null for none, local-only and unregistered hosts. */
export function providerAdapter(profile, registry = { github: GITHUB }) {
  const selected = profile?.adapters?.provider;
  const adapter = selected?.version === '1' && Object.hasOwn(registry, selected.id) ? registry[selected.id] : null;
  if (adapter && !PROVIDER_METHODS.every((name) => typeof adapter[name] === 'function'))
    throw new TypeError('provider adapter ' + selected.id + ' does not implement ' + PROVIDER_METHODS.join(', '));
  return adapter;
}
