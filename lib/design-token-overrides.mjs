import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// Consumer styles may use shared custom properties and classes. Their visual
// declarations belong to Agentic Design System.
// The whole --agentic-* namespace is the owner's, so a new shared token is covered without an edit here.
// Names that go on with base- belong to the data-view library, which owns that theme.
const sharedVariable = /^--agentic-(?!base-)/u;
// These are host-supplied geometry inputs consumed by the owner styles.
const hostInputs = new Set(['--agentic-dashboard-top-inset', '--agentic-document-page-width', '--agentic-floating-panel-block-start-offset',
  '--agentic-floating-panel-bottom-offset', '--agentic-inspector-max-block-size', '--agentic-scroll-block-size',
  '--agentic-section-offset', '--agentic-table-content-size', '--agentic-table-frame-max-block-size', '--agentic-widget-card-padding']);
// A family covers its parts, such as field and field-label. Products name their own classes with the same prefix,
// so a class is listed here only once no registered consumer restyles it. Containers that only lay out product content stay open.
const sharedFamilies = ['action-heading', 'base-floating-panel', 'calendar', 'code', 'collection', 'color', 'comparison-tray',
  'dashboard-range', 'dialog', 'disclosure', 'document-page', 'editor-workspace', 'field', 'fill-handle', 'floating-panel', 'geo', 'heading', 'hover', 'icon',
  'inline-chip', 'inline-editor', 'inspector-drawer', 'ktv', 'map-group', 'map-marker', 'map-route', 'map-routes', 'map-selection',
  'menu', 'notice', 'panel-bottom', 'panel-disclosure', 'panel-main', 'panel-section', 'panel-tab', 'range', 'reference',
  'region-message', 'review-bar', 'ribbon', 'rich-text', 'skills', 'slide', 'sticky', 'toolbar', 'transit', 'tree', 'usage-notes', 'viewer-surface', 'zoom-control'];
const sharedNames = ['action', 'busy', 'checkbox-group', 'column-resize-handle', 'control-edge', 'control-selected', 'dashboard-card',
  'dashboard-header', 'dashboard-observation', 'form-control', 'form-controls', 'grid-filter', 'input-controls', 'map-attribution', 'map-source-target',
  'map-status', 'markdown-toolbar', 'notifications', 'panel-body', 'panel-card', 'panel-control-group', 'panel-expand-collapse-all',
  'panel-header', 'panel-icon', 'panel-surface', 'panel-title', 'placeholder', 'popover-surface', 'progress', 'row-resize-handle', 'selection-outline',
  'sheet-handle', 'slider', 'source-explorer', 'status', 'switch', 'table-column-header', 'table-frame', 'table-head', 'toggle-group',
  'visually-hidden'];
const sharedClass = new RegExp(String.raw`\.agentic-(?:(?:${sharedFamilies.join('|')})(?:-[\w-]+|__[\w-]+)?|${sharedNames.join('|')})(?![\w-])`, 'u');
const presentation = /(?:^|[;{])\s*(?:border(?:-[\w-]+)?|box-shadow|outline(?:-[\w-]+)?|background(?:-[\w-]+)?|color|font(?:-[\w-]+)?|line-height|letter-spacing|padding(?:-[\w-]+)?|appearance)\s*:/u;

function cssCode(text) {
  return text.replace(/\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/gu, ' ')
    .replace(/\\([0-9a-f]{1,6})(?:\r\n|[ \t\r\n\f])?|\\([^\r\n\f])/giu, (_, hex, char) => {
      const point = Number.parseInt(hex, 16);
      return char ?? (point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '\uFFFD');
    });
}

const normalize = value => value.trim().replace(/\s+/gu, ' ');

// Embedded owner artifacts are accepted only at the registered release and
// only when their bytes match its pinned manifest.
export function verifyEmbeddedCss(path, entry, blob) {
  const p = entry.embeddedProjection;
  if (!p || !path.startsWith(p.directory + '/')) return false;
  const name = path.slice(p.directory.length + 1);
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const pin = JSON.parse(blob(p.pinPath));
  const bytes = blob(p.directory + '/' + p.manifest);
  const manifest = JSON.parse(bytes);
  const file = manifest.files?.find(row => row.path === name);
  if (!/^[\w.-]+$/u.test(name) || pin.repository !== p.repository.replace('github.com/', '')
    || pin.revision !== p.revision || pin.manifestSha256 !== p.manifestSha256
    || hash(bytes) !== p.manifestSha256 || manifest.schema !== 'sheets/artifact/v1' || !file
    || blob(path).length !== file.bytes || hash(blob(path)) !== file.sha256)
    throw new Error('fleet-reuse: invalid embedded owner artifact ' + path);
  return true;
}

export function designTokenOverrides(text, compareValues = false) {
  const css = cssCode(text);
  const findings = [];
  for (const match of css.matchAll(/(--[\w-]+)\s*:([^;{}]*)/gu)) {
    const name = match[1];
    if (sharedVariable.test(name) && !hostInputs.has(name)) {
      findings.push('redeclares centrally owned ' + name + (compareValues ? ': ' + normalize(match[2]) : ''));
    }
  }
  for (const match of css.matchAll(/(?<=^|[{}])\s*([^{}]+)\{(?=([^{}]*))/gu)) {
    const selector = match[1].trim();
    const subjects = selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/gu, '');
    if (!selector.startsWith('@') && sharedClass.test(subjects) && presentation.test(match[2])) {
      findings.push('redefines a shared surface in ' + normalize(selector) + (compareValues ? ': ' + normalize(match[2]) : ''));
    }
  }
  return findings;
}

const matrixUrl = new URL('../catalog/design-consumer-matrix.json', import.meta.url);
const text = bytes => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

// A compiled stylesheet may contain the owner declarations. Its registered
// manifest and every tracked input must match the same candidate tree.
export function verifyGeneratedCss(rule, css, read) {
  const manifest = JSON.parse(text(read(rule.manifest)));
  if (manifest.schema !== rule.schema || !Array.isArray(manifest.inputs) || !Array.isArray(manifest.outputs)) return false;
  const output = manifest.outputs.find(row => row.path === rule.output);
  const profile = manifest.inputs.find(row => row.path === (rule.sourceProfile ?? rule.profile));
  if (!output || output.bytes !== css.length || output.sha256 !== digest(css) || !profile) return false;
  const source = read(rule.profile);
  if (profile.bytes !== source.length || profile.sha256 !== digest(source)) return false;
  if (rule.external) {
    const revision = manifest.source?.revision ?? manifest.sourceRevision;
    const dirty = manifest.source?.sourceDirty ?? manifest.sourceDirty;
    return /^[a-f0-9]{40}$/u.test(revision ?? '') && dirty === false
      && (!rule.prefix || css.subarray(0, source.length).equals(source));
  }
  if (!css.subarray(0, source.length).equals(source)) return false;
  return manifest.inputs.every(row => {
    if (typeof row.path !== 'string' || !/^[\w./-]+$/u.test(row.path) || row.path.startsWith('/') || row.path.split('/').includes('..')) return false;
    const bytes = read(row.path);
    return row.bytes === bytes.length && row.sha256 === digest(bytes);
  });
}

// Inspect the candidate tree including unchanged files. In Commerce's static registry projection an exact
// owner blob may implement or preview UsageNotes under any file name; an edited copy is a local variant.
export function checkUsageNotesOwnership({ repository, root, revision, git, ownerAssets, matrix }) {
  matrix ??= JSON.parse(readFileSync(matrixUrl, 'utf8'));
  if (repository === matrix.designSystemOwner) return;
  const projections = matrix.consumers.find(row => row.repository === repository)?.deliveredCss;
  const ownerName = matrix.designSystemOwner?.split('/').at(-1);
  const paths = ['*.css', '*.scss', '*.less', '*.js', '*.jsx', '*.mjs', '*.cjs', '*.ts', '*.tsx',
    '*.vue', '*.svelte', '*.html', '*.astro'];
  let candidates;
  try {
    candidates = text(git(root, ['grep', '-IlziE', '-e',
      'usage[-_ ]?notes|registry-(fold|note-)|usageButton|noteIcon', revision, '--', ...paths]));
  } catch (error) {
    if (error.status === 1) return;
    throw error;
  }
  for (const match of candidates.split('\0').filter(Boolean)) {
    const path = match.slice(revision.length + 1);
    if (repository === matrix.owner
      && ['lib/design-token-overrides.mjs', '__tests__/workflow-bounds.test.mjs'].includes(path)) continue;
    const source = text(git(root, ['show', revision + ':' + path]));
    if (projections?.[path.replace(/[^/]+$/u, 'registry.css')] === 'site/registry.css') {
      ownerAssets ??= JSON.parse(readFileSync(new URL('../catalog/owner-reuse.json', import.meta.url), 'utf8')).assets;
      const hash = text(git(root, ['rev-parse', revision + ':' + path])).trim();
      if (ownerAssets.some(([owner, file, ...ids]) => owner === ownerName
        && file === 'site/' + path.split('/').at(-1) && ids.includes(hash))) continue;
      if (/(?:^|\/)usage-notes\.(?:css|js)$/u.test(path)) throw new Error('fleet-reuse: unverified UsageNotes projection ' + path);
    }
    const local = /\b(?:class|function|const|let|var)\s+(?:[\w$]*UsageNotes(?:Icon|Panel|Button|Trigger)?|usageButton)\b/iu;
    const markup = /(?:class(?:Name)?\s*[:=]|classList\.add\()\s*['"`][^'"`\n]*(?:agentic-usage-notes|registry-(?:fold|note-))/u;
    const selectors = /(?:[.#](?:[\w-]*usage[-_]?notes|registry-(?:fold|note-))|\[\s*(?:class|aria-label)[^\]]*usage[-_ ]?notes)[^{};]*\{/iu;
    const override = /<UsageNotes\b[^>]*\s(?:style|className|icon|panel|render\w*)\s*=/u;
    if (local.test(source) || markup.test(source) || selectors.test(source) || override.test(source)
      || /\.css$/u.test(path) && selectors.test(cssCode(source))
      || /Usage notes:/iu.test(source) && /(?:showPopover\(|function noteIcon\()/u.test(source))
      throw new Error('fleet-reuse: use shared UsageNotes without local variants or overrides in ' + path);
  }
}

export function checkChangedDesignStyles({ repository, root, revision, base, git, ci = false, ownerAssets, matrix }) {
  matrix ??= JSON.parse(readFileSync(matrixUrl, 'utf8'));
  checkUsageNotesOwnership({ repository, root, revision, git, ownerAssets, matrix });
  const entry = matrix.consumers.find(row => row.repository === repository);
  if (!entry) return;
  if (entry.kind === 'headless') {
    const surface = text(git(root, ['ls-tree', '-r', '-z', '--name-only', revision])).split('\0')
      .find(path => /\.(?:css|scss|sass|less|html|tsx|jsx|vue|svelte)$/iu.test(path));
    if (surface) throw new Error(`fleet-reuse: ${repository} has a browser surface in ${surface}; register its Design System binding`);
    return;
  }
  if (ci) {
    base = text(git(root, ['merge-base', revision, 'refs/remotes/origin/main'])).trim();
    if (base === revision) base = text(git(root, ['rev-parse', revision + '^'])).trim();
  }
  if (!/^[a-f0-9]{40}$/u.test(base ?? '')) throw new Error('fleet-reuse: exact design comparison base required');
  const selected = (filter, names) => text(git(root, ['diff', '--name-only', '-z', '--no-renames',
    '--diff-filter=' + filter, base, revision, '--', ...names])).split('\0').filter(Boolean);
  const blob = path => Buffer.from(git(root, ['show', `${revision}:${path}`]));
  // Whether the bytes at a path are exactly a published owner file: the named one, or any stylesheet when none is named.
  const isOwnerCopy = (path, source) => {
    ownerAssets ??= JSON.parse(readFileSync(new URL('../catalog/owner-reuse.json', import.meta.url), 'utf8')).assets;
    const owner = matrix.designSystemOwner?.split('/').at(-1), hash = text(git(root, ['rev-parse', `${revision}:${path}`])).trim();
    return ownerAssets.some(([name, file, ...hashes]) => name === owner && (source ? file === source : file.endsWith('.css')) && hashes.includes(hash));
  };
  const isProjection = path => {
    if (verifyEmbeddedCss(path, entry, blob)) return true;
    const source = entry.deliveredCss?.[path];
    if (source) {
      if (!isOwnerCopy(path, source)) throw new Error(`fleet-reuse: ${repository} altered Design System projection ${path}`);
      return true;
    }
    const generated = entry.generatedCss?.[path];
    if (generated) {
      if (!entry.deliveredCss?.[generated.profile]
        || !verifyGeneratedCss(generated, blob(path), blob))
        throw new Error(`fleet-reuse: ${repository} invalid generated Design System stylesheet ${path}`);
      return true;
    }
    const projected = entry.projectedCss?.[path];
    // An exact copy still holds only the owner's styles. The owner-reuse gate governs where copies may live.
    if (!projected) return isOwnerCopy(path);
    try {
      if (blob(path).equals(blob(projected))) return true;
    } catch { return false; }
    throw new Error(`fleet-reuse: ${repository} altered projected stylesheet ${path}`);
  };
  // This product shows views that another product built, so its builder must read that product's manifest.
  if (entry.kind === 'indirect' && !text(blob(entry.consumptionPath)).includes(entry.consumptionMarker))
    throw new Error(`fleet-reuse: ${repository} must consume ${entry.consumptionMarker} in ${entry.consumptionPath}`);
  if (entry.intentPalette) {
    const { ownerPath, projectionPath, derivationPath, forbiddenLiteral } = entry.intentPalette, derivation = text(blob(derivationPath));
    if (!isOwnerCopy(projectionPath, ownerPath)) throw new Error(`fleet-reuse: ${repository} altered the central intent palette in ${projectionPath}`);
    if (!derivation.includes(projectionPath.split('/').at(-1)) || derivation.includes(forbiddenLiteral))
      throw new Error(`fleet-reuse: ${repository} must derive its intents from the central palette in ${derivationPath}`);
  }
  // Delivered owner styles must remain authentic even when the candidate leaves them unchanged.
  for (const path of Object.keys(entry.deliveredCss ?? {})) isProjection(path);
  // Registered application styles cannot retain local copies of shared tokens or surfaces.
  for (const path of entry.ownedStylesheets ?? []) {
    if (isProjection(path)) continue;
    const [finding] = designTokenOverrides(text(blob(path)));
    if (finding) throw new Error(`fleet-reuse: ${repository} ${finding} in ${path}`);
  }
  if (entry.sharedTheme) {
    const { path, specifier } = entry.sharedTheme;
    const css = text(blob(path)).replace(/\/\*[\s\S]*?\*\//gu, '');
    const imports = [...css.matchAll(/@import\s+(['"])([^'"]+)\1\s*;/gu)].map(match => match[2]);
    if (imports.filter(value => value === specifier).length !== 1)
      throw new Error(`fleet-reuse: ${repository} must import ${specifier} once in ${path}`);
    let matches;
    try {
      matches = text(git(root, ['grep', '-l', '-z', '-E', '-e', '--agentic-theme-[a-z0-9-]+[[:space:]]*:',
        revision, '--', '*.css'])).split('\0').filter(Boolean);
    } catch (error) {
      if (error.status !== 1) throw error;
      matches = [];
    }
    for (const match of matches) {
      const file = match.slice(revision.length + 1);
      if (isProjection(file)) continue;
      const overrides = designTokenOverrides(text(blob(file))).filter(value => value.startsWith('redeclares centrally owned --agentic-theme-'));
      if (overrides.length) throw new Error(`fleet-reuse: ${repository} ${overrides[0]} in ${file}; import ${specifier}`);
    }
  }
  const added = new Set(selected('A', ['*.css']));
  const changed = selected('AMT', ['*.css']);
  for (const path of changed) {
    if (isProjection(path)) continue;
    const current = designTokenOverrides(text(git(root, ['show', `${revision}:${path}`])), true);
    const inherited = added.has(path) ? [] : designTokenOverrides(text(git(root, ['show', `${base}:${path}`])), true);
    for (const finding of current) {
      const index = inherited.indexOf(finding);
      if (index === -1) throw new Error(`fleet-reuse: ${repository} ${finding} in ${path}`);
      inherited.splice(index, 1);
    }
  }
}
