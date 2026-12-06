#!/usr/bin/env node

import { runMcpCli } from '../lib/mcp-http.mjs';

try {
  await runMcpCli();
} catch (error) {
  process.stderr.write(`agentic-os-mcp: ${error.message}\n`);
  process.exitCode = 1;
}
