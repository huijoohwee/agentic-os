import { execFileSync } from 'node:child_process';

// Base owns the browser bundle generator and its tracked output contract.
export function reconcileBaseBrowserArtifact(root, plan, run = (exe, args) => execFileSync(exe, args, {
  cwd: root, encoding: 'utf8', timeout: 300_000, maxBuffer: 8 * 1024 * 1024,
})) {
  const outputs = ['browser-data-view.js', 'browser-data-view.css', 'dropdown-menus.js', 'browser-data-view.manifest.json']
    .map(name => `packages/views-react/dist/${name}`);
  run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund']);
  run('node', ['scripts/build-browser-data-view.mjs', '--write']);
  const changed = run('git', ['diff', '--name-only', '--', ...outputs]).trim().split('\n').filter(Boolean);
  for (const file of changed) {
    if (!outputs.includes(file)) throw new Error(`Unexpected Base browser artifact: ${file}`);
    run('git', ['ls-files', '--error-unmatch', '--', file]);
    if (!plan.files.includes(file)) plan.files.push(file);
  }
}
