/** Version-bound, local-only evaluation for the bounded advisory reviewer. */
import { createHash } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { readBoundedFile } from '../src/catalog-input.mjs';
import { LOCAL_REVIEW_SCHEMA, MAX_PROFILE_BYTES, reviewLocalDiff } from '../src/local-review.mjs';

export const LOCAL_REVIEW_EVALUATION_SCHEMA = 'agentic-os/local-review-evaluation-receipt/v1';
export const LOCAL_REVIEW_DATASET_SCHEMA = 'agentic-os/local-review-dataset/v1';
export const MAX_DATASET_BYTES = 512_000;
export const MAX_EVALUATION_MS = 7_200_000;
const SHA256 = /^[a-f0-9]{64}$/u;
const OID = /^[a-f0-9]{40}$/u;
const DIGEST = value => createHash('sha256').update(value).digest('hex');
const KEYS = (value, names) => value !== null && typeof value === 'object' && !Array.isArray(value)
  && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...names].sort());
const fail = code => { throw Object.assign(new Error(code), { code }); };

function pinnedBytes(path, limit, label) {
  if (typeof path !== 'string' || !isAbsolute(path) || resolve(path) !== path) fail(`${label}-path-invalid`);
  let canonical, before, bytes, after;
  try {
    canonical = realpathSync(path);
    before = lstatSync(path);
    if (canonical !== path || !before.isFile() || before.isSymbolicLink() || before.nlink !== 1
      || before.size < 1 || before.size > limit || (before.mode & 0o022) !== 0) fail(`${label}-file-invalid`);
    bytes = readBoundedFile(path, limit, label);
    after = lstatSync(path);
  } catch (error) {
    if (/^[a-z0-9-]{1,64}$/u.test(error?.code ?? '')) throw error;
    fail(`${label}-unavailable`);
  }
  if (before.dev !== after.dev || before.ino !== after.ino || before.mode !== after.mode
    || before.nlink !== after.nlink || before.size !== after.size || before.mtimeMs !== after.mtimeMs
    || before.ctimeMs !== after.ctimeMs || bytes.byteLength !== after.size) fail(`${label}-changed`);
  return bytes;
}

function safeRelative(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 1024 && !value.startsWith('/')
    && !/[\\\x00-\x1f\x7f]/u.test(value) && value.split('/').every(part => part && part !== '.' && part !== '..');
}

function validDataset(bytes) {
  let text, value;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); value = JSON.parse(text); }
  catch { fail('dataset-json-invalid'); }
  if (`${JSON.stringify(value, null, 2)}\n` !== text
    || !KEYS(value, ['schema', 'cases']) || value.schema !== LOCAL_REVIEW_DATASET_SCHEMA
    || !Array.isArray(value.cases) || value.cases.length !== 20) fail('dataset-schema-invalid');
  const ids = new Set(), diffs = new Set(); let known = 0, clean = 0;
  for (const item of value.cases) {
    if (!KEYS(item, ['id', 'label', 'repo', 'repository', 'plan', 'planSha256', 'criteria', 'base', 'head', 'expected'])
      || typeof item.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/u.test(item.id) || ids.has(item.id)
      || !['known-defect', 'clean'].includes(item.label) || typeof item.repo !== 'string' || !isAbsolute(item.repo)
      || resolve(item.repo) !== item.repo || typeof item.repository !== 'string' || item.repository.length < 1
      || item.repository.length > 256 || /[\x00-\x1f\x7f]/u.test(item.repository) || !safeRelative(item.plan)
      || !SHA256.test(item.planSha256 ?? '') || !OID.test(item.base ?? '') || !OID.test(item.head ?? '')
      || item.base === item.head || !Array.isArray(item.criteria) || item.criteria.length < 1 || item.criteria.length > 16
      || item.criteria.some(criterion => typeof criterion !== 'string' || !/^[A-Za-z][A-Za-z0-9-]{0,31}$/u.test(criterion))
      || new Set(item.criteria).size !== item.criteria.length || !Array.isArray(item.expected)) fail('dataset-case-invalid');
    try { if (realpathSync(item.repo) !== item.repo) fail('dataset-repository-path-invalid'); }
    catch (error) { if (error?.code?.startsWith('dataset-')) throw error; fail('dataset-repository-unavailable'); }
    if (item.expected.length > 8 || item.label === 'known-defect' && item.expected.length < 1
      || item.label === 'clean' && item.expected.length !== 0) fail('dataset-label-invalid');
    const anchors = new Set();
    for (const anchor of item.expected) {
      if (!KEYS(anchor, ['file', 'side', 'line', 'criterion']) || !safeRelative(anchor.file)
        || !['base', 'head'].includes(anchor.side) || !Number.isSafeInteger(anchor.line) || anchor.line < 1
        || !item.criteria.includes(anchor.criterion)) fail('dataset-anchor-invalid');
      const key = JSON.stringify([anchor.file, anchor.side, anchor.line, anchor.criterion]);
      if (anchors.has(key)) fail('dataset-anchor-duplicate');
      anchors.add(key);
    }
    const diff = JSON.stringify([item.repository, item.base, item.head]);
    if (diffs.has(diff)) fail('dataset-diff-duplicate');
    ids.add(item.id); diffs.add(diff);
    if (item.label === 'known-defect') known += 1; else clean += 1;
  }
  if (known !== 10 || clean !== 10) fail('dataset-class-balance-invalid');
  return value;
}

function boundedReceipt(status, datasetDigest, profileDigest, started, code, caseId) {
  return Object.freeze({ schema: LOCAL_REVIEW_EVALUATION_SCHEMA, status, authority: false,
    authorizesEffects: false, independentReview: false, datasetSha256: datasetDigest,
    profileSha256: profileDigest, elapsedMs: Math.max(0, Math.round(performance.now() - started)),
    ...(caseId ? { caseId } : {}), ...(code ? { refusal: { code } } : {}) });
}

function advisoryBinding(report, item, profileDigest) {
  if (report?.schema !== LOCAL_REVIEW_SCHEMA || report.status !== 'advisory' || report.authority !== false
    || report.authorizesEffects !== false || report.independentReview !== false || report.repository !== item.repository
    || report.base !== item.base || report.head !== item.head || report.plan?.path !== item.plan
    || report.plan?.revision !== item.base || report.plan?.sha256 !== item.planSha256
    || JSON.stringify(report.plan?.criteria) !== JSON.stringify(item.criteria)
    || !Array.isArray(report.findings) || !report.procedure || !report.model || !report.runtime
    || report.model.profileDigest !== profileDigest || !SHA256.test(report.model.digest ?? '')
    || !OID.test(report.model.revision ?? '') || !SHA256.test(report.runtime.digest ?? '')
    || !OID.test(report.runtime.revision ?? '') || !SHA256.test(report.procedure.digest ?? '')
    || typeof report.procedure.id !== 'string' || typeof report.procedure.revision !== 'string') fail('review-report-unbound');
  const procedure = { id: report.procedure.id, revision: report.procedure.revision, digest: report.procedure.digest };
  const model = { sourceUrl: report.model.sourceUrl, revision: report.model.revision, digest: report.model.digest,
    license: report.model.license };
  const runtime = { id: report.runtime.id, sourceUrl: report.runtime.sourceUrl, revision: report.runtime.revision,
    version: report.runtime.version, digest: report.runtime.digest, license: report.runtime.license };
  if (![model.sourceUrl, model.license, runtime.id, runtime.sourceUrl, runtime.version, runtime.license]
    .every(value => typeof value === 'string' && value.length > 0 && !/[\x00-\x1f\x7f]/u.test(value))
    || !['MIT', 'Apache-2.0'].includes(model.license) || !['MIT', 'Apache-2.0'].includes(runtime.license))
    fail('review-artifact-binding-invalid');
  return { procedure, model, runtime, key: JSON.stringify([procedure, model, runtime]) };
}

/** Run the exact 10-defect/10-clean corpus through the existing read-only review API. */
export async function evaluateLocalReviewDataset({ datasetPath, profilePath, signal, maxElapsedMs = MAX_EVALUATION_MS } = {}) {
  const started = performance.now(); let datasetDigest = '', profileDigest = '', caseId;
  if (!Number.isSafeInteger(maxElapsedMs) || maxElapsedMs < 1 || maxElapsedMs > MAX_EVALUATION_MS)
    return boundedReceipt('blocked', datasetDigest, profileDigest, started, 'evaluation-time-limit-invalid');
  let datasetBytes, profileBytes, dataset;
  try {
    datasetBytes = pinnedBytes(datasetPath, MAX_DATASET_BYTES, 'dataset');
    profileBytes = pinnedBytes(profilePath, MAX_PROFILE_BYTES, 'profile');
    datasetDigest = DIGEST(datasetBytes); profileDigest = DIGEST(profileBytes); dataset = validDataset(datasetBytes);
  } catch (error) {
    const code = /^[a-z0-9-]{1,64}$/u.test(error?.code ?? '') ? error.code : 'evaluation-input-invalid';
    return boundedReceipt('blocked', datasetDigest, profileDigest, started, code);
  }
  const controller = new AbortController(); let timedOut = false;
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, maxElapsedMs);
  let binding = null, knownDetected = 0, unsupportedFindings = 0; const cases = [];
  try {
    for (const item of dataset.cases) {
      caseId = item.id;
      if (controller.signal.aborted) fail(timedOut ? 'evaluation-timeout' : 'cancelled');
      if (DIGEST(pinnedBytes(profilePath, MAX_PROFILE_BYTES, 'profile')) !== profileDigest) fail('profile-drift');
      const report = await reviewLocalDiff({ repo: item.repo, repository: item.repository, plan: item.plan,
        criteria: item.criteria, base: item.base, head: item.head, profilePath, signal: controller.signal });
      if (report?.status === 'refused') fail(timedOut ? 'evaluation-timeout' : report.refusal?.code ?? 'local-review-refused');
      const current = advisoryBinding(report, item, profileDigest);
      if (binding && current.key !== binding.key) fail('evaluation-artifact-drift');
      binding ??= current;
      const detected = item.label === 'known-defect' && report.findings.some(finding => item.expected.some(anchor =>
        finding.file === anchor.file && finding.side === anchor.side && finding.line === anchor.line
        && finding.criterion === anchor.criterion));
      if (detected) knownDetected += 1;
      if (item.label === 'clean') unsupportedFindings += report.findings.length;
      cases.push(Object.freeze({ id: item.id, label: item.label, detected,
        findingCount: report.findings.length }));
    }
    if (controller.signal.aborted || performance.now() - started > maxElapsedMs) fail(timedOut ? 'evaluation-timeout' : 'cancelled');
    if (DIGEST(pinnedBytes(profilePath, MAX_PROFILE_BYTES, 'profile')) !== profileDigest) fail('profile-drift');
    const passed = knownDetected >= 8 && unsupportedFindings <= 1;
    return Object.freeze({ schema: LOCAL_REVIEW_EVALUATION_SCHEMA, status: passed ? 'passed' : 'failed',
      authority: false, authorizesEffects: false, independentReview: false, datasetSha256: datasetDigest,
      profileSha256: profileDigest, procedure: binding.procedure, model: binding.model, runtime: binding.runtime,
      thresholds: Object.freeze({ knownCases: 10, minimumKnownDetected: 8, cleanCases: 10, maximumUnsupportedFindings: 1 }),
      results: Object.freeze({ knownDetected, unsupportedFindingsOnClean: unsupportedFindings,
        cases: Object.freeze(cases) }),
      measurements: Object.freeze({ inferenceCalls: cases.length,
        elapsedMs: Math.max(0, Math.round(performance.now() - started)) }) });
  } catch (error) {
    const code = timedOut ? 'evaluation-timeout'
      : /^[a-z0-9-]{1,64}$/u.test(error?.code ?? '') ? error.code : 'evaluation-failed';
    return boundedReceipt('blocked', datasetDigest, profileDigest, started, code, caseId);
  } finally {
    clearTimeout(timer); signal?.removeEventListener('abort', abort);
  }
}
const usage = `Usage: node scripts/agentic-os-review-evaluate.mjs --dataset=<absolute-local-json> --profile=<absolute-local-json> [--timeout-ms=<1..${MAX_EVALUATION_MS}>]

Runs one sequential, read-only 10-defect/10-clean evaluation through the local advisory reviewer.
No model or dataset is downloaded, and the receipt cannot authorize effects or independent review.`;

function cliRefusal(code) {
  return { schema: LOCAL_REVIEW_EVALUATION_SCHEMA, status: 'blocked', authority: false,
    authorizesEffects: false, independentReview: false, refusal: { code } };
}

try {
  const { values } = parseArgs({ args: process.argv.slice(2), allowPositionals: false, strict: true,
    options: { help: { type: 'boolean', short: 'h' }, dataset: { type: 'string' },
      profile: { type: 'string' }, 'timeout-ms': { type: 'string' } } });
  if (values.help) { process.stdout.write(`${usage}\n`); process.exit(0); }
  let maxElapsedMs = MAX_EVALUATION_MS;
  if (values['timeout-ms'] !== undefined) {
    if (!/^[1-9][0-9]{0,6}$/u.test(values['timeout-ms'])) throw Error('cli-arguments-invalid');
    maxElapsedMs = Number(values['timeout-ms']);
    if (!Number.isSafeInteger(maxElapsedMs) || maxElapsedMs > MAX_EVALUATION_MS) throw Error('cli-arguments-invalid');
  }
  const controller = new AbortController(), abort = () => controller.abort();
  process.once('SIGINT', abort); process.once('SIGTERM', abort);
  try {
    const receipt = await evaluateLocalReviewDataset({ datasetPath: values.dataset, profilePath: values.profile,
      maxElapsedMs, signal: controller.signal });
    process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    if (receipt.status !== 'passed') process.exitCode = 2;
  } finally {
    process.removeListener('SIGINT', abort); process.removeListener('SIGTERM', abort);
  }
} catch {
  process.stdout.write(`${JSON.stringify(cliRefusal('cli-arguments-invalid'), null, 2)}\n`);
  process.exitCode = 2;
}

