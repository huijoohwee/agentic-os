/** Exact GitHub review projection and merge-queue handoff. */
import {
  isGithubProviderAvailable,
  runGithubCliWithFallback,
} from '../lib/github-http-transport.mjs';
import { loadRepositoryProfile, resolveRepositoryRoot } from './git-repository.mjs';
import { remoteTransport } from './git.mjs';
import { canonicalJson, governanceDigest, validateRepositoryProfile } from './governance.mjs';
import { repositoryIdentity, remoteRepositoryIdentity, restListReviews, restReadReview,
  restReviewNumber, restWriteReview } from './github-rest.mjs';
export { remoteRepositoryIdentity } from './github-rest.mjs';

export const GITHUB_ADAPTER = Object.freeze({ id: 'github', version: '1' });
export const GITHUB_CAPABILITIES = Object.freeze([
  'read-only-review-observation',
  'host-qualified-repository-pin',
]);
export const GITHUB_REVIEW_OBSERVATION_SCHEMA = 'agentic-os/github-review-observation/v1';
const FIELDS = [
  'number', 'state', 'url', 'mergeStateStatus', 'headRefOid', 'headRefName',
  'baseRefName', 'headRepository', 'isCrossRepository', 'body', 'autoMergeRequest',
].join(',');
const repositoryName = (value) => typeof value === 'string' ? value : value?.nameWithOwner ?? null;

export function bindProfileToRemote(profile, root) {
  const configured = repositoryIdentity(profile.repository);
  const prefix = 'refs/remotes/';
  const suffix = profile.canonical.remoteRef.startsWith(prefix)
    ? profile.canonical.remoteRef.slice(prefix.length) : '';
  const separator = suffix.indexOf('/');
  const remote = separator > 0 ? suffix.slice(0, separator) : null;
  const transport = remoteTransport(remote, root);
  const observed = remoteRepositoryIdentity(transport.fetchUrl);
  if (!configured || !observed || configured.host !== observed.host
    || configured.name !== observed.name) {
    const error = new Error(
      'GitHub profile repository does not match one exact canonical remote fetch/push URL',
    );
    error.reason = 'blocked-provider-repository-identity';
    throw error;
  }
  return { ...observed, remote: transport.name };
}

function urlHost(value) {
  try { return new URL(value).host.toLowerCase(); } catch { return null; }
}

function branchName(value) {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._/-]{0,254}$/u.test(value)
    && !value.includes('..') && !value.includes('//') && !value.includes('@{')
    && !value.endsWith('/') && !value.endsWith('.')
    && !value.split('/').some((part) => part.startsWith('.') || part.endsWith('.lock')) ? value : null;
}

export function ghAvailable({ timeoutMs = 2_000 } = {}) {
  return isGithubProviderAvailable({ timeoutMs });
}

export let lastError = null, lastHttpStatus = null;

/** GraphQL refused the last call before any effect, for quota or because the host blocks it; REST can still answer. */
export function graphQlUnavailable(message = lastError, status = lastHttpStatus) {
  return /graphql:\s*(?:api\s+)?rate limit (?:already )?exceeded/iu.test(message ?? '')
    || status === 403 && /\bgraphql (?:api )?is (?:not available|unavailable|disabled)\b/iu.test(message ?? '');
}

export function providerHttpStatus(error) {
  const raw = `${error.stdout ?? ''}${error.stderr ?? ''}`;
  const match = raw.match(/\bHTTP\s+(\d{3})\b|"status"\s*:\s*"?(\d{3})"?/iu);
  return match ? Number(match[1] ?? match[2]) : null;
}

export function isAbsentClassicProtection(status, message) {
  return status === 404 && /\bbranch not protected\b/iu.test(message ?? '');
}

export function providerMessage(error) {
  const raw = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim();
  if (!raw) return String(error.message ?? 'unknown provider error');
  try {
    const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    const detail = (parsed.errors ?? [])
      .map((entry) => (typeof entry === 'string' ? entry : entry.message ?? ''))
      .filter(Boolean)
      .join('; ');
    return [parsed.message, detail].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  } catch {
    return raw.split('\n').filter(Boolean).slice(0, 2).join(' ');
  }
}

export function gh(args, { cwd = process.cwd(), json = true, input, timeoutMs = 15_000 } = {}) {
  const result = runGithubCliWithFallback(args, {
    cwd, json, input, timeoutMs,
    formatMessage: providerMessage,
    formatStatus: providerHttpStatus,
  });
  lastError = result.ok ? null : result.error;
  lastHttpStatus = result.ok ? null : result.httpStatus;
  return result.ok ? result.value : null;
}

/** `gh pr list` for one lane ref, answered over REST when GraphQL is unavailable. */
export function listReviews(ref, { cwd, repository, state = 'all', limit, fields }) {
  const rows = gh(['pr', 'list', '--repo', repository, '--state', state, '--head', ref,
    '--limit', String(limit), '--json', fields], { cwd });
  return Array.isArray(rows) || !graphQlUnavailable() ? rows
    : restListReviews(args => gh(args, { cwd }), repositoryIdentity(`github.com/${repository}`), ref, { state, limit });
}

function identityExact(review, {
  ref, expectedHead, expectedRepository, baseBranch,
}) {
  const expected = repositoryIdentity(expectedRepository);
  const headRepository = repositoryName(review?.headRepository);
  const baseRepository = repositoryName(review?.baseRepository);
  const headHost = urlHost(review?.headRepository?.url);
  const baseHost = urlHost(review?.baseRepository?.url);
  const repositoryExact = expected !== null
    && urlHost(review?.url) === expected.host
    && headRepository === expected.name
    && (!headHost || headHost === expected.host)
    && (baseRepository === expected.name && (!baseHost || baseHost === expected.host)
      || (baseRepository === null && review?.isCrossRepository === false));
  return ['OPEN', 'MERGED'].includes(review?.state)
    && review.headRefOid === expectedHead
    && review.headRefName === ref
    && review.baseRefName === baseBranch
    && repositoryExact;
}

function receipt({
  ref, identity, review, written = true, mutationAttempted = false,
  failureReason = null, sourceHeadCurrent = true, writeResultUnknown = false,
  reobservedAfterMutation = false, reobservationExact = false,
}) {
  const exact = identityExact(review, identity) && sourceHeadCurrent
    && (!mutationAttempted || reobservedAfterMutation);
  const queueEntry = exact ? review?.mergeQueueEntry ?? null : null;
  const accepted = Boolean(exact && (review.state === 'MERGED' || queueEntry));
  return {
    schema: 'agentic-os-provider-handoff/v1',
    provider: 'github-gh',
    ok: accepted && written && failureReason === null,
    reason: failureReason ?? (!written ? mutationAttempted
      ? 'review-write-result-unknown' : 'review-observation-failed'
      : !exact ? 'review-identity-mismatch'
        : !queueEntry && review.state !== 'MERGED' ? 'tested-ordering-unavailable'
          : !accepted ? 'provider-handoff-not-observed' : null),
    ref,
    headSha: review?.headRefOid ?? null,
    sourceHeadBound: Boolean(exact),
    reviewMutationAttempted: mutationAttempted,
    reviewWriteResultUnknown: writeResultUnknown,
    reviewReobservedAfterMutation: reobservedAfterMutation,
    reviewReobservationExact: Boolean(reobservedAfterMutation && reobservationExact
      && sourceHeadCurrent),
    reviewRequiresAttention: Boolean(mutationAttempted && (!written || !exact || failureReason)),
    orderingArmed: Boolean(exact && queueEntry),
    testedProtectedOrdering: Boolean(exact && queueEntry),
    queueEntry,
    pr: review,
  };
}

function reviewSnapshot(url, call, target, restFallback) {
    if (!url) return null;
    const graph = call([
    'api', 'graphql', '--hostname', target.host,
    '-f', 'query=query($url:URI!){resource(url:$url){... on PullRequest{' +
      'number state url mergeStateStatus headRefOid headRefName baseRefName body ' +
      'headRepository{nameWithOwner url} baseRepository{nameWithOwner url} isCrossRepository ' +
      'autoMergeRequest{enabledAt} ' +
      'mergeQueueEntry{id position state}}}}', '-F', `url=${url}`,
    ])?.data?.resource ?? null;
    return graph ?? (restFallback() ? restReadReview(call, target, restReviewNumber(url, target)) : null);
}

export function enqueue(ref, {
  cwd = process.cwd(), title, body, expectedHead, expectedRepository,
  baseBranch, provider = gh, assertSourceHead = null, preserveExistingText = false, canAdvanceReviewHead = null,
} = {}) {
  if (typeof preserveExistingText !== 'boolean') throw new TypeError('review text preservation must be boolean');
  const reviewIdentity = { ref, expectedHead, expectedRepository, baseBranch };
  const call = (args, json = true) => provider(args, { cwd, json });
  const restFallback = () => provider === gh && graphQlUnavailable();
  const target = repositoryIdentity(expectedRepository);
  const sourceBranch = branchName(ref);
  const revision = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u.test(expectedHead ?? '');
  if (!target || !branchName(baseBranch) || !sourceBranch || !revision) {
    return receipt({
      ref,
      identity: reviewIdentity,
      review: null,
      written: false,
      failureReason: !target ? 'repository-identity-missing'
        : !sourceBranch ? 'source-identity-missing'
          : !revision ? 'source-revision-missing' : 'base-identity-missing',
    });
  }
  const pin = (args) => [...args, '--repo', expectedRepository];
  const view = pin(['pr', 'view', ref, '--json', FIELDS]);
  const identity = (review) => identityExact(review, reviewIdentity);
  const snapshot = url => reviewSnapshot(url, call, target, restFallback);
  const list = () => {
    const graph = call(pin([
      'pr', 'list', '--state', 'all', '--head', ref, '--limit', '2', '--json', FIELDS,
    ]));
    return Array.isArray(graph) ? graph : restFallback() ? restListReviews(call, target, ref) : null;
  };
  const bodyExact = (review) => identity(review)
    && review.body?.split('\n').includes(`Source-Head: ${expectedHead}`);
  const sourceHeadCurrent = () => {
    if (typeof assertSourceHead !== 'function') return false;
    try { return assertSourceHead() === true; } catch { return false; }
  };
  const sourceHeadReason = () => typeof assertSourceHead === 'function'
    ? 'source-ref-moved' : 'source-head-assertion-missing';
  const reobserve = (fallback = null) => {
    const projected = call(view);
    const listed = projected || !restFallback() ? null : restListReviews(call, target, ref);
    const candidate = projected ?? listed?.find(identity) ?? listed?.[0] ?? fallback;
    const observed = snapshot(candidate?.url);
    return { review: observed ?? candidate, fresh: observed !== null || candidate !== fallback };
  };
  const unknownWrite = (fallback = null) => {
    const { review, fresh } = reobserve(fallback);
    const sourceCurrent = sourceHeadCurrent();
    return receipt({ ref, identity: reviewIdentity,
      review, written: false, mutationAttempted: true,
      failureReason: 'review-write-result-unknown', sourceHeadCurrent: sourceCurrent,
      writeResultUnknown: true, reobservedAfterMutation: fresh,
      reobservationExact: fresh && bodyExact(review) });
  };
  const listed = list();
  if (!Array.isArray(listed)) {
    return receipt({
      ref,
      identity: reviewIdentity,
      review: null,
      written: false,
    });
  }
  const matching = listed.filter((review) => identity(review));
  const existing = matching.length === 1 ? matching[0] : listed[0] ?? null;
  if (listed.length > 1 || (existing && !identity(existing))) {
    return receipt({
      ref, identity: reviewIdentity, review: existing,
    });
  }
  const observedExisting = snapshot(existing?.url);
  if (existing && preserveExistingText && !bodyExact(observedExisting) && identity(observedExisting)
      && observedExisting.state === 'OPEN' && observedExisting.autoMergeRequest == null && observedExisting.mergeQueueEntry == null
      && observedExisting.mergeStateStatus !== 'QUEUED' && typeof canAdvanceReviewHead === 'function') {
    const trailers = (observedExisting.body ?? '').split('\n').filter(line => line.startsWith('Source-Head:'));
    const prior = trailers.length === 1 ? trailers[0].match(/^Source-Head: ([a-f0-9]{40})$/u)?.[1] : null;
    if (prior && canAdvanceReviewHead(prior) === true) {
      body = observedExisting.body.replace(trailers[0], `Source-Head: ${expectedHead}`);
      title = null; preserveExistingText = false;
    }
  }
  if (existing && preserveExistingText || bodyExact(observedExisting) && observedExisting.mergeQueueEntry) {
    const sourceCurrent = sourceHeadCurrent();
    return receipt({
      ref, identity: reviewIdentity,
      review: observedExisting, sourceHeadCurrent: sourceCurrent,
      failureReason: !bodyExact(observedExisting) ? 'review-source-head-unbound'
        : sourceCurrent ? null : sourceHeadReason(),
    });
  }

  let mutationAttempted = false;
  if (existing?.state === 'OPEN') {
    if (body) {
      if (!sourceHeadCurrent()) return receipt({ ref,
        identity: reviewIdentity, review: existing,
        written: false, failureReason: sourceHeadReason(), sourceHeadCurrent: false });
      mutationAttempted = true;
      if (call(pin(['pr', 'edit', ref, '--body', body]), false) === null
        && (!restFallback() || restWriteReview(call, target, `/${existing.number}`, 'PATCH', [['body', body]]) === null))
        return unknownWrite(existing);
    }
    if (title) {
      if (!sourceHeadCurrent()) { const observed = mutationAttempted ? reobserve(existing) : null;
        if (mutationAttempted) sourceHeadCurrent();
        return receipt({ ref, identity: reviewIdentity,
          review: observed?.review ?? existing, mutationAttempted,
          failureReason: sourceHeadReason(), sourceHeadCurrent: false,
          reobservedAfterMutation: observed?.fresh ?? false,
          reobservationExact: Boolean(observed?.fresh && bodyExact(observed.review)) }); }
      mutationAttempted = true;
      if (call(pin(['pr', 'edit', ref, '--title', title]), false) === null
        && (!restFallback() || restWriteReview(call, target, `/${existing.number}`, 'PATCH', [['title', title]]) === null))
        return unknownWrite(existing);
    }
  } else if (!existing) {
    if (!sourceHeadCurrent()) return receipt({ ref,
      identity: reviewIdentity, review: null,
      written: false, failureReason: sourceHeadReason(), sourceHeadCurrent: false });
    mutationAttempted = true;
    if (call(pin([
      'pr', 'create', '--base', baseBranch, '--head', ref,
      '--title', title ?? ref, '--body', body ?? '',
    ]), false) === null && (!restFallback() || restWriteReview(call, target, '', 'POST', [
      ['base', baseBranch], ['head', ref], ['title', title ?? ref], ['body', body ?? ''],
    ]) === null)) return unknownWrite();
  }
  const { review: final, fresh } = reobserve(existing);
  const verified = (!mutationAttempted || fresh) && bodyExact(final);
  const sourceCurrent = sourceHeadCurrent();
  return receipt({
    ref,
    identity: reviewIdentity,
    review: final,
    written: true,
    mutationAttempted,
    sourceHeadCurrent: sourceCurrent,
    reobservedAfterMutation: mutationAttempted && fresh,
    reobservationExact: mutationAttempted && fresh && verified,
    failureReason: !sourceCurrent ? sourceHeadReason()
      : mutationAttempted && !verified ? 'written-but-identity-failed' : null,
  });
}

function frozen(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.values(value).forEach(frozen);
  return Object.freeze(value);
}

function githubProfile(value) {
  const profile = validateRepositoryProfile(value);
  if (profile.adapters.provider?.id !== GITHUB_ADAPTER.id
    || profile.adapters.provider.version !== GITHUB_ADAPTER.version) {
    throw new TypeError('repository profile does not select github adapter version 1');
  }
  const target = repositoryIdentity(profile.repository);
  const prefix = 'refs/heads/';
  const baseBranch = profile.canonical.localRef.startsWith(prefix)
    ? branchName(profile.canonical.localRef.slice(prefix.length)) : null;
  if (!target || !baseBranch) throw new TypeError('GitHub profile identity is invalid');
  return { profile, target, baseBranch };
}

export function observeGitHubReview({
  ref, expectedHead, profile: value, cwd = process.cwd(), provider = gh,
} = {}) {
  const { profile, target, baseBranch } = githubProfile(value);
  const repository = resolveRepositoryRoot(cwd);
  const observedRemote = bindProfileToRemote(profile, repository);
  if (!branchName(ref) || !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u.test(expectedHead ?? '')) {
    throw new TypeError('GitHub review identity is invalid');
  }
  const pin = (args) => [...args, '--repo', profile.repository];
  const supplied = provider(pin([
    'pr', 'list', '--state', 'all', '--head', ref, '--limit', '2', '--json', FIELDS,
  ]), { cwd: repository, json: true });
  const listed = Array.isArray(supplied) ? JSON.parse(canonicalJson(supplied))
    : provider === gh && graphQlUnavailable()
      ? restListReviews((args) => provider(args, { cwd: repository, json: true }), target, ref) : null;
  const matching = listed ? listed.filter((review) => identityExact(review, {
    ref, expectedHead, expectedRepository: profile.repository, baseBranch,
  })) : [];
  const review = matching.length === 1 ? matching[0] : null;
  const payload = {
    schema: GITHUB_REVIEW_OBSERVATION_SCHEMA,
    configuredRepository: profile.repository,
    repositoryHost: target.host,
    observedRemoteName: observedRemote.remote,
    observedRemoteRepository: observedRemote.repository,
    adapter: { ...GITHUB_ADAPTER },
    baseBranch,
    ref,
    expectedHead,
    sourceHeadBound: review !== null,
    reason: listed === null ? 'provider-read-failed'
      : matching.length > 1 ? 'review-identity-ambiguous'
        : review ? null : listed.length === 0 ? 'review-not-found' : 'review-identity-mismatch',
    review,
    capabilities: [...GITHUB_CAPABILITIES],
    authority: { runtime: 'consumer', release: 'consumer' },
  };
  return frozen({ ...payload, observationDigest: governanceDigest(payload) });
}

/** Reuse an existing review only while its exact prior head remains open and unarmed. */
export function assertOpenReviewUpdate(input, observe = observeGitHubReview) {
  const result = observe(input);
  const review = observe === observeGitHubReview && result?.sourceHeadBound
    ? reviewSnapshot(result.review.url, (args, json = true) => gh(args, { cwd: input.cwd, json }), repositoryIdentity(input.profile.repository), () => false)
    : result?.review;
  if (result?.sourceHeadBound && !review && graphQlUnavailable()) throw Object.assign(
    new Error('Update needs the PR merge-queue state, which only GitHub GraphQL reports and is unavailable here; rerun land where GraphQL works'),
    { reason: 'blocked-publication-review-queue-unknown' });
  if (result?.sourceHeadBound !== true || review?.state !== 'OPEN' || review.headRefOid !== input.expectedHead || input.expectedPr != null && review.number !== input.expectedPr
    || review.mergeQueueEntry != null || review.mergeStateStatus === 'QUEUED')
    throw Object.assign(new Error('Update requires the same exact open, unqueued PR with auto-merge disabled'),
      { reason: 'blocked-publication-review-update' });
  if (review.autoMergeRequest != null)
    throw Object.assign(new Error('Update requires the same exact open, unqueued PR with auto-merge disabled; '
      + `run: gh pr merge ${review.number} --disable-auto --repo ${input.profile?.repository}, then rerun land; the new head needs fresh approval`),
      { reason: 'blocked-publication-review-update' });
  return review;
}

export function createGitHubAdapter(options = {}) {
  const repository = resolveRepositoryRoot(options.repository ?? process.cwd());
  const profile = loadRepositoryProfile({ repository, profilePath: options.profilePath });
  githubProfile(profile);
  bindProfileToRemote(profile, repository);
  const provider = options.provider ?? gh;
  return Object.freeze({
    ...GITHUB_ADAPTER,
    capabilities: GITHUB_CAPABILITIES,
    profile,
    observe: ({ ref, expectedHead }) => observeGitHubReview({
      ref, expectedHead, profile, cwd: repository, provider,
    }),
  });
}
