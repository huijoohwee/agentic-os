#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { reviewLocalDiff } from '../src/local-review.mjs';

const usage = `Usage: npm run review:local -- --repo=<path> --base=<full-sha> --head=<full-sha> --model=<installed-name:tag>

Optional: --models-root=<path> --ollama-bin=<path> --port=<loopback-port>
Prints bounded local advisory JSON. It writes no files or Git refs and calls only loopback HTTP.`;

try {
  const { values } = parseArgs({ args: process.argv.slice(2), allowPositionals: false, strict: true,
    options: { help: { type: 'boolean', short: 'h' }, repo: { type: 'string' },
      base: { type: 'string' }, head: { type: 'string' }, model: { type: 'string' },
      'models-root': { type: 'string' }, 'ollama-bin': { type: 'string' }, port: { type: 'string' } } });
  if (values.help) { process.stdout.write(`${usage}\n`); process.exit(0); }
  for (const name of ['repo', 'base', 'head', 'model'])
    if (!values[name]) throw new Error(`--${name} is required`);
  const port = values.port === undefined ? 11434 : Number(values.port);
  if (values.port !== undefined && !/^\d{1,5}$/u.test(values.port)) throw new Error('--port must be an integer from 1 to 65535');
  const report = await reviewLocalDiff({ repo: values.repo, base: values.base, head: values.head,
    modelName: values.model, modelsRoot: values['models-root'], ollamaBin: values['ollama-bin'], port });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`agentic-os-review: ${error.message}\n`);
  process.exitCode = 2;
}
