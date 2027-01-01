import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const snapshotPath = 'sheets/invocation-catalog.json';
const projectionPath = '.agentic-os/owner-projections.json';
// The Sheets build derives these from its Design System files, so they change together with the design pin.
const designOutputs = [
  ...['toolbar', 'floating-panel', 'panel-section', 'collection-layout', 'skills-commands'].map(name => `${name}.css.gz`),
  'floating-panel.js', 'panel-section.js', 'collection-layout.js', 'skills-commands.js', 'toolbar-icons.js', 'icons.json',
  'floating-panel.js.gz', 'collection-layout.js.gz',
  'app.mjs', 'app.mjs.gz', 'browser-data-view.css', 'browser-data-view.css.gz',
  ...['action.css', 'command-ribbon.css', 'dialog-shell.css', 'field.css', 'hover.css', 'popover-surface.css', 'rich-text.css',
    'shared-ui-profile.css', 'worksheet.css', 'document-review.css', 'document-review.js', 'slide-deck.css', 'slide-deck.js', 'action.js', 'color.js', 'command-menu.js', 'command-ribbon.js', 'dialog.js',
    'dialog-shell.js', 'dropdown-menu.js', 'field.js', 'hover-text.js', 'panel-section.js', 'toolbar-icons.js', 'worksheet.js',
    'zoom-control.js', 'skills-commands.js', 'icons.json'].flatMap(name => [name, `${name}.gz`]),
].map(name => `sheets/dist/${name}`);
const paths = new Set([
  ...designOutputs,
  snapshotPath,
  projectionPath,
  'sheets/dist/artifact-manifest.json',
  'sheets/dist/artifact-digest.json',
  'sheets/dist/floating-panel.mjs',
  'sheets/dist/sw.js',
]);
const maxPatchBytes = 96_000;
const baseViews = 'design/base-views';
const baseNames = ['browser-data-view.js', 'browser-data-view.css'];

const run = (cwd, executable, args, input) => execFileSync(executable, args, {
  cwd, timeout: 120_000, maxBuffer: 4 * 1024 * 1024, input,
});
const git = (root, args, input) => run(root, 'git', args, input);
const gitPaths = (bytes) => bytes.toString().split('\0').filter(Boolean);
const readJson = (root, file) => JSON.parse(readFileSync(join(root, file), 'utf8'));

// The Sheets build requires its Base bundle to embed the profiles it uses itself. The bundle is too
// large for the patch, so both jobs write it from one Base commit that `base` has checked.
export function refreshBaseViews(root, plan, { design, readOwnerBlob, base }) {
  const embedded = Buffer.concat([readFileSync(join(root, 'design/shared-ui-profile.css')),
    readOwnerBlob('agentic-design-system', design, 'site/vendor/base-profile.css')]);
  const embeds = css => css.subarray(0, embedded.length).equals(embedded);
  if (embeds(gunzipSync(readFileSync(join(root, baseViews, 'browser-data-view.css.gz'))))) return { ready: true };
  const revision = base();
  if (!revision) return { ready: false };
  const pin = readJson(root, `${baseViews}/pin.json`);
  const bundle = baseNames.map(name => [name, readOwnerBlob('agentic-base', revision, pin.source + name)]);
  if (!embeds(bundle[1][1])) return { ready: false };
  const write = (file, bytes) => {
    writeFileSync(join(root, file), bytes);
    if (!plan.files.includes(file)) plan.files.push(file);
  };
  for (const [name, raw] of bundle) {
    const packed = Buffer.from(gzipSync(raw, { level: 9 }));
    packed[9] = 255; // The Sheets build fixes the gzip OS byte so every platform writes the same file.
    pin.files[name] = createHash('sha256').update(raw).digest('hex');
    write(`${baseViews}/${name}.gz`, packed);
    if (name.endsWith('.js')) {
      write(`sheets/dist/${name}`, raw);
      write(`sheets/dist/${name}.gz`, packed);
    }
  }
  pin.revision = revision;
  write(`${baseViews}/pin.json`, JSON.stringify(pin, null, 2) + '\n');
  return { ready: true, baseRevision: revision };
}

// The projection job selects Base main; the promote job must reuse that exact commit.
export function selectBaseRevision(main, isAncestor, projecting, projected) {
  if (projecting) return main();
  if (!projected) return null;
  const current = main();
  if (projected !== current && !isAncestor('agentic-base', projected, current)) throw new Error('Sheets Base bundle is not on protected Base main');
  return projected;
}

export function sheetsBaseViews(root, plan, catalog, { readOwnerBlob, mainRevision, ownerAncestry, projectSheets }) {
  return refreshBaseViews(root, plan, { design: catalog.pins['agentic-design-system'], readOwnerBlob,
    base: () => selectBaseRevision(() => mainRevision(root, 'huijoohwee/agentic-base'), ownerAncestry(root, catalog),
      projectSheets, process.env.AOS_SHEETS_BASE_REVISION) });
}

export function verifyPaths(files) {
  if (!files.includes(snapshotPath) || files.some(file => !paths.has(file))) {
    throw new Error('Expected only registered Sheets invocation projection paths');
  }
}

// The Sheets build copies these modules verbatim. Enroll only copies proven
// against both the consumer source and the selected owner catalog.
export function sheetCopyEnrollments(records, assets, copies) {
  const updated = { ...records };
  for (const { path, source, blob, sourceBlob } of copies) {
    const asset = assets.find(row => row[0] === 'agentic-sheets' && row[1] === source);
    if (!asset || blob !== sourceBlob || sourceBlob !== asset[2]) continue;
    const row = { owner: 'agentic-sheets', source };
    if (updated[path] && JSON.stringify(updated[path]) !== JSON.stringify(row))
      throw new Error(`Conflicting Sheets projection: ${path}`);
    updated[path] = row;
  }
  return updated;
}

function enrollSheetCopies(root) {
  const records = readJson(root, projectionPath);
  const catalog = readJson(root, 'node_modules/agentic-os/catalog/owner-reuse.json');
  const tracked = new Set(gitPaths(git(root, ['ls-files', '-z', '--', 'sheets'])));
  const blob = path => {
    const bytes = readFileSync(join(root, path));
    return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  };
  const copies = [...tracked].filter(path => /^sheets\/dist\/[\w-]+\.mjs$/u.test(path))
    .map(path => ({ path, source: 'sheets/' + path.split('/').at(-1) }))
    .filter(({ source }) => tracked.has(source))
    .map(row => ({ ...row, blob: blob(row.path), sourceBlob: blob(row.source) }));
  const updated = sheetCopyEnrollments(records, catalog.assets, copies);
  if (JSON.stringify(updated) !== JSON.stringify(records))
    writeFileSync(join(root, projectionPath), JSON.stringify(updated, null, 2) + '\n');
}

export function makeSheetsProjection(root, revision) {
  run(root, 'npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund']);
  const lock = readJson(root, 'package-lock.json');
  if (lock.packages['node_modules/agentic-os']?.resolved
    !== 'https://codeload.github.com/huijoohwee/agentic-os/tar.gz/' + revision) {
    throw new Error('Sheets lockfile must use the selected Agentic OS release');
  }
  const source = readFileSync(join(root, 'node_modules/agentic-os/catalog/invocation.json'));
  const snapshot = readJson(root, snapshotPath);
  snapshot.revision = revision;
  snapshot.sourceSha256 = 'sha256:' + createHash('sha256').update(source).digest('hex');
  snapshot.entries = JSON.parse(source).entries.map(entry => ({
    token: entry.token,
    summary: entry.summary,
    subject: entry.kind[0].toUpperCase() + entry.kind.slice(1),
    verb: entry.action || 'Unspecified',
    object: entry.accepts?.join(', ') || entry.name || entry.value || 'Unspecified',
  }));
  writeFileSync(join(root, snapshotPath), JSON.stringify(snapshot, null, 2) + '\n');
  run(root, 'npm', ['run', 'build:sheets']);
  enrollSheetCopies(root);
  verifyPaths(gitPaths(git(root, ['diff', '--name-only', '-z'])));
  if (git(root, ['ls-files', '--others', '--exclude-standard']).length
    || git(root, ['diff', '--summary']).length) {
    throw new Error('Unexpected file or mode change in the Sheets projection');
  }
  const patch = git(root, ['diff', '--binary', '--no-ext-diff']);
  if (patch.length > maxPatchBytes) throw new Error('Sheets projection exceeds the patch budget');
  return patch.toString('base64');
}

export function applySheetsProjection(root, encoded, base, patchBase) {
  if (base !== patchBase || !encoded || encoded.length > (maxPatchBytes / 3) * 4
    || !/^[A-Za-z0-9+/]+={0,2}$/u.test(encoded)) {
    throw new Error('Sheets projection is missing, stale or outside the patch budget');
  }
  const patch = Buffer.from(encoded, 'base64');
  if (patch.toString('base64') !== encoded) throw new Error('Invalid Sheets projection encoding');
  const entries = gitPaths(git(root, ['apply', '--numstat', '-z'], patch));
  const files = entries.map(entry => entry.match(/^(?:\d+|-)\t(?:\d+|-)\t([^\t]+)$/u)?.[1] ?? '');
  verifyPaths(files);
  if (new Set(files).size !== files.length || git(root, ['apply', '--summary'], patch).length) {
    throw new Error('Unexpected file or mode change in the Sheets projection');
  }
  git(root, ['apply', '--index', '--check'], patch);
  git(root, ['apply', '--index'], patch);
}
