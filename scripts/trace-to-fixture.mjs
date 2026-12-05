#!/usr/bin/env node
// Dev-only converter from PII/secret-scrubbed failed agent-toolkit-run/v1 or RunTrace JSON to deterministic regression fixtures.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TRACE_FIXTURE_SCHEMA = 'agentic-os/trace-regression-fixture/v1';

const SECRET_KEY_RE = /^(?:api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|bearer[_-]?token|secret|client[_-]?secret|password|passwd|authorization|cookie|set-cookie|private[_-]?key)$/iu;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gu;
const SECRET_TOKEN_RE = /\b(?:sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/gu;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/gu;
const HOME_PATH_RE = /(?:\/Users\/|\/home\/|C:\\Users\\)[^/\s"\\]+/gu;

function scrubString(value) {
  return value
    .replace(BEARER_RE, 'Bearer [REDACTED_TOKEN]')
    .replace(SECRET_TOKEN_RE, '[REDACTED_SECRET]')
    .replace(EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(HOME_PATH_RE, '/workspace');
}

export function scrubTraceSecrets(value) {
  if (typeof value === 'string') return scrubString(value);
  if (Array.isArray(value)) return value.map(scrubTraceSecrets);
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [key, entry] of Object.entries(value)) {
    out[key] = SECRET_KEY_RE.test(key) && entry != null ? '[REDACTED_SECRET]' : scrubTraceSecrets(entry);
  }
  return out;
}

const canonical = v => Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}` : JSON.stringify(v);

export function convertTraceToFixture(traceInput, { fixtureId = null, allowNonFailed = false } = {}) {
  if (!traceInput || typeof traceInput !== 'object' || Array.isArray(traceInput)) {
    throw new TypeError('traceInput must be a trace object');
  }
  const status = traceInput.status ?? 'failed';
  if (!allowNonFailed && status !== 'failed') {
    throw new Error(`convertTraceToFixture requires a failed trace (received status=${String(status)})`);
  }
  const scrubbed = scrubTraceSecrets(traceInput);
  const rawSpans = Array.isArray(scrubbed.spans) ? scrubbed.spans : (Array.isArray(scrubbed.events) ? scrubbed.events : []);
  const toolSpans = rawSpans.filter(s => s && (s.kind === 'tool' || s.type === 'tool' || typeof s.toolName === 'string'));
  const toolTrajectory = toolSpans.map(s => ({
    name: String(s.toolName ?? s.component?.id ?? s.operation ?? 'unknown-tool'),
    status: String(s.status ?? 'completed'),
    ...(s.reasonCode ? { reasonCode: String(s.reasonCode) } : {}),
    ...(s.arguments !== undefined ? { arguments: s.arguments } : {}),
  }));
  const body = {
    schema: TRACE_FIXTURE_SCHEMA,
    fixtureId: fixtureId ?? `fixture-${String(scrubbed.runId ?? 'trace').replace(/[^A-Za-z0-9._-]+/gu, '-')}`,
    sourceSchema: String(scrubbed.schema ?? 'run-trace/v1'),
    runId: String(scrubbed.runId ?? 'unknown-run'),
    originalStatus: String(status),
    reasonCode: scrubbed.reasonCode ?? null,
    defaultEgress: false,
    estimatedCostUsd: 0,
    target: scrubbed.target ?? null,
    toolTrajectory,
    spans: rawSpans,
    expectedAssertions: {
      forbidReasonCodes: scrubbed.reasonCode ? [String(scrubbed.reasonCode)] : ['tool_failed', 'model_failed'],
      expectedToolSequence: toolTrajectory.filter(t => t.status === 'completed').map(t => t.name),
      maxCostUsd: 0,
    },
  };
  const fixtureDigest = createHash('sha256').update(canonical(body)).digest('hex');
  return Object.freeze({ ...body, fixtureDigest });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = prefix => args.find(a => a.startsWith(prefix))?.slice(prefix.length);
  const inputPath = opt('--input=');
  if (!inputPath) {
    process.stderr.write('usage: trace-to-fixture.mjs --input=<trace.json> [--output=<fixture.json>] [--id=<id>] [--allow-non-failed]\n');
    process.exitCode = 1;
  } else {
    const raw = JSON.parse(readFileSync(resolve(inputPath), 'utf8'));
    const fixture = convertTraceToFixture(raw, { fixtureId: opt('--id=') ?? null, allowNonFailed: args.includes('--allow-non-failed') });
    const serialized = `${JSON.stringify(fixture, null, 2)}\n`;
    const outputPath = opt('--output=');
    if (outputPath) writeFileSync(resolve(outputPath), serialized);
    else process.stdout.write(serialized);
  }
}
