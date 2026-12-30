import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const execute = (cwd, exe, args) => execFileSync(exe, args, {
  cwd, encoding: 'utf8', timeout: 300_000, maxBuffer: 8 * 1024 * 1024,
});
const install = ['ci', '--ignore-scripts', '--no-audit', '--no-fund'];

// Base owns the browser bundle generator and its tracked output contract.
export function reconcileBaseBrowserArtifact(root, plan, run = (exe, args) => execute(root, exe, args)) {
  const outputs = ['browser-data-view.js', 'browser-data-view.css', 'dropdown-menus.js', 'browser-data-view.manifest.json']
    .map(name => `packages/views-react/dist/${name}`);
  run('npm', install);
  run('node', ['scripts/build-browser-data-view.mjs', '--write']);
  const changed = run('git', ['diff', '--name-only', '--', ...outputs]).trim().split('\n').filter(Boolean);
  for (const file of changed) {
    if (!outputs.includes(file)) throw new Error(`Unexpected Base browser artifact: ${file}`);
    run('git', ['ls-files', '--error-unmatch', '--', file]);
    if (!plan.files.includes(file)) plan.files.push(file);
  }
}

export function reconcileCommerceGeo(root, plan) {
  execute(root, 'npm', install);
  execute(root, 'node', ['scripts/agentic-geo-projection.mjs', '--write']);
  for (const file of ['package.json', 'package-lock.json', 'config/agentic-geo-core.pin.json',
    'public/local-first/agentic-geo-core.mjs', 'public/local-first/geo-svg-view.mjs', 'public/local-first/geo-transit-stops.mjs']) {
    if (!plan.files.includes(file)) plan.files.push(file);
  }
}

const graphRepository = 'huijoohwee/agentic-graph';
const graphManifest = 'config/graph-data-view.json';
const graphOutputs = ['graph-data-view.css', 'graph-data-view.js', 'graph-ui-tokens.css'];
const designSource = 'node_modules/agentic-design-system/site/';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

// Design System files that Commerce ships in a version other than the one its Graph view was built from.
function staleGraphInputs(root, manifest) {
  return manifest.inputs.filter(input => input.path.startsWith(designSource))
    .map(input => ({ file: input.path.slice(designSource.length), sha256: input.sha256 }))
    .filter(({ file, sha256 }) => {
      const shipped = join(root, 'public/agentic-design-system', file);
      return existsSync(shipped) && digest(readFileSync(shipped)) !== sha256;
    }).map(({ file }) => file);
}

// Commerce embeds a browser view that Graph builds, so new Design System files need a rebuild from a Graph main that
// uses them too. Graph gets its update in the same round and may merge later. Commerce rejects a view with another
// stylesheet, so it waits for Graph then; any other difference can catch up in a later round.
export function reconcileCommerceGraphView(root, plan, design, { graphMain, readGraph, run = execute }) {
  const outdated = staleGraphInputs(root, JSON.parse(readFileSync(join(root, graphManifest), 'utf8')));
  if (!outdated.length) return { ready: true };
  const revision = graphMain(graphRepository);
  const dependency = JSON.parse(readGraph(graphRepository, revision, 'canvas/package.json')).dependencies?.['agentic-design-system'];
  if (/[/#]([a-f0-9]{40})$/u.exec(dependency ?? '')?.[1] !== design) {
    console.log(`agentic-graph main does not use the selected Design System version yet. Outdated in the Commerce view: ${outdated.join(', ')}`);
    return { ready: !outdated.some(file => file.endsWith('.css')) };
  }
  const temp = mkdtempSync(join(tmpdir(), 'commerce-graph-view-'));
  try {
    const source = join(temp, 'source'), built = join(temp, 'view');
    run(temp, 'git', ['init', '--quiet', source]);
    run(source, 'git', ['fetch', '--quiet', '--no-tags', '--depth=1', `https://github.com/${graphRepository}.git`, revision]);
    run(source, 'git', ['checkout', '--quiet', '--detach', revision]);
    run(source, 'npm', install);
    run(source, 'node', ['canvas/scripts/build-data-view-adapter.mjs', '--out-dir', built]);
    const manifestBytes = readFileSync(join(built, 'graph-data-view.manifest.json'));
    const manifest = JSON.parse(manifestBytes);
    if (manifest.sourceRevision !== revision || manifest.sourceDirty !== false
      || JSON.stringify(manifest.outputs.map(output => output.path).sort()) !== JSON.stringify(graphOutputs))
      throw new Error('Graph data view does not come from the selected Graph revision');
    const stale = staleGraphInputs(root, manifest);
    if (stale.length) throw new Error(`Graph data view still uses other Design System files: ${stale.join(', ')}`);
    const files = { [graphManifest]: manifestBytes };
    for (const { path, sha256 } of manifest.outputs) {
      files[`public/local-first/${path}`] = readFileSync(join(built, path));
      if (digest(files[`public/local-first/${path}`]) !== sha256) throw new Error(`Graph data view output differs from its manifest: ${path}`);
    }
    for (const [file, bytes] of Object.entries(files)) {
      if (bytes.equals(readFileSync(join(root, file)))) continue;
      writeFileSync(join(root, file), bytes);
      if (!plan.files.includes(file)) plan.files.push(file);
    }
  } finally { rmSync(temp, { recursive: true, force: true }); }
  return { ready: true };
}

export function waitForGraph() {
  console.log('agentic-commerce-os waits: its Graph view needs the new stylesheet. A later run retries after the agentic-graph pin PR merges.');
  return { changed: false, status: 'waiting-for-agentic-graph' };
}

const basePin = 'config/agentic-base-data-view.json';
const baseManifest = 'packages/views-react/dist/browser-data-view.manifest.json';
const baseProfile = 'packages/views-react/src/browser/shared-ui-profile.css';

// Commerce also embeds the browser view that Base builds and keeps beside its source. Commerce accepts that view only
// with the stylesheet it ships itself, so a new stylesheet waits until Base main has moved to the same version.
export function reconcileCommerceBaseView(root, plan, { baseMain, readBase }) {
  const pin = JSON.parse(readFileSync(join(root, basePin), 'utf8'));
  const shipped = digest(readFileSync(join(root, 'public/local-first/shared-ui-profile.css')));
  const carriesShipped = ({ inputs }) => inputs.some(input => input.path === baseProfile && input.sha256 === shipped);
  if (carriesShipped(pin)) return { ready: true };
  const revision = baseMain('huijoohwee/agentic-base'), manifestBytes = readBase(revision, baseManifest), manifest = JSON.parse(manifestBytes);
  if (!carriesShipped(manifest)) return { ready: false };
  if (manifest.sourceContract !== pin.contract.source) throw new Error('Base data view has another contract than Commerce uses');
  const files = {}, outputs = pin.outputs.map(output => {
    const built = manifest.outputs.find(row => row.path === output.sourcePath);
    const bytes = built && readBase(revision, `${dirname(baseManifest)}/${output.sourcePath}`);
    if (!bytes || digest(bytes) !== built.sha256) throw new Error(`Base data view output differs from its manifest: ${output.sourcePath}`);
    files[output.path] = bytes;
    return { ...output, bytes: bytes.length, sha256: built.sha256 };
  });
  const updated = { ...pin, source: { ...pin.source, revision, buildManifestSha256: digest(manifestBytes) },
    build: manifest.bundle, inputs: manifest.inputs, outputs };
  const write = (file, bytes) => {
    writeFileSync(join(root, file), bytes);
    if (!plan.files.includes(file)) plan.files.push(file);
  };
  for (const [path, bytes] of Object.entries(files)) {
    // Commerce keeps the large bundle packed. The fixed OS byte gives every platform the same file.
    const packed = existsSync(join(root, `public/local-first/${path}.gz`)) && gzipSync(bytes, { level: 9 });
    if (packed) packed[9] = 255;
    write(`public/local-first/${path}${packed ? '.gz' : ''}`, packed || bytes);
  }
  write(basePin, JSON.stringify(updated, null, 2) + '\n');
  return { ready: true };
}

export function waitForBaseView() {
  console.log('agentic-commerce-os waits: its Base view needs the new stylesheet. A later run retries after the agentic-base pin PR merges.');
  return { changed: false, status: 'waiting-for-agentic-base' };
}
