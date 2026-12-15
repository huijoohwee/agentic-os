#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { reviewLocalDiff, LOCAL_REVIEW_SCHEMA } from '../src/local-review.mjs';

const usage = `Usage: npm run review:local -- --repo=<path> --repository=<identity> --plan=<repo-relative-path> --criteria=<id,id> --base=<full-sha> --head=<full-sha> --profile=<local-json>

Runs one bounded, read-only local advisory pass. The plan is read from the exact base commit.
The profile must pin local Hugging Face model and MLX-VLM runtime artifacts. No download or fallback occurs.`;

try {
  const { values } = parseArgs({ args: process.argv.slice(2), allowPositionals: false, strict: true,
    options: { help: { type: 'boolean', short: 'h' }, repo: { type: 'string' }, repository: { type: 'string' },
      plan: { type: 'string' }, criteria: { type: 'string' }, base: { type: 'string' }, head: { type: 'string' },
      profile: { type: 'string' } } });
  if (values.help) { process.stdout.write(`${usage}\n`); process.exit(0); }
  const controller = new AbortController();
  const abort = () => controller.abort();
  process.once('SIGINT', abort);
  process.once('SIGTERM', abort);
  try {
    const report = await reviewLocalDiff({ repo: values.repo, repository: values.repository,
      plan: values.plan, criteria: typeof values.criteria === 'string' ? values.criteria.split(',') : null,
      base: values.base, head: values.head, profilePath: values.profile, signal: controller.signal });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (report.status === 'refused') process.exitCode = 2;
  } finally {
    process.removeListener('SIGINT', abort);
    process.removeListener('SIGTERM', abort);
  }
} catch {
  process.stdout.write(`${JSON.stringify({ schema: LOCAL_REVIEW_SCHEMA, status: 'refused',
    authorizesEffects: false, refusal: { code: 'cli-arguments-invalid' } }, null, 2)}\n`);
  process.exitCode = 2;
}
