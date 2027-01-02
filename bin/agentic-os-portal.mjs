#!/usr/bin/env node
// `npm run portal`: start and stop the fleet's local Dev servers from one page.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDevPortal, devRepositories } from '../lib/dev-portal.mjs';

const here = fileURLToPath(new URL('..', import.meta.url));
// Repositories sit beside the canonical checkout, also when this runs from a task worktree.
const canonical = dirname(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: here, encoding: 'utf8' }).trim());
const root = dirname(canonical);
const catalog = JSON.parse(readFileSync(join(here, 'catalog', 'fleet-ownership.json'), 'utf8'));
const portal = createDevPortal({ repositories: devRepositories(root, catalog), styleRoot: join(root, 'agentic-design-system', 'site') });
const port = Number(process.env.PORT ?? 4170);
portal.server.once('error', error => { console.error(error.message); process.exit(1); });
portal.server.listen(port, '127.0.0.1', () => console.log(`Agentic OS portal: http://127.0.0.1:${portal.server.address().port}/`));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { portal.close(); setTimeout(() => process.exit(0), 500); });
