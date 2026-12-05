import { readFileSync } from 'node:fs';

// Consumer styles may use shared custom properties and classes. Their visual
// declarations belong to Agentic Design System.
const sharedVariable = /^--agentic-(?:font-|line-height-|toolbar-|panel-|floating-panel-|popover-|control-|dashboard-|hover-|ktv-|menu-|icon-)/u;
const sharedClass = /\.agentic-(?:base-floating-panel(?:-[\w-]+)?|floating-panel(?:-[\w-]+)?|panel-(?:surface|header|title|body|disclosure(?:-[\w-]+)?|main(?:--[\w-]+)?(?:-dock)?|bottom(?:--[\w-]+)?(?:-dock)?|section(?:-[\w-]+)?)|editor-workspace(?:-[\w-]+)?|selection-outline|form-control|control-edge|toolbar(?:-dock|-item)?|dashboard-card|popover-surface|color-palette|calendar-picker|menu(?:-option)?)(?![\w-])/u;
// These are host-supplied geometry inputs consumed by the owner styles.
const placementInputs = new Set(['--agentic-dashboard-top-inset',
  '--agentic-floating-panel-block-start-offset', '--agentic-floating-panel-bottom-offset']);
const presentation = /(?:^|[;{])\s*(?:border(?:-[\w-]+)?|box-shadow|outline(?:-[\w-]+)?|background(?:-[\w-]+)?|color|font(?:-[\w-]+)?|line-height|letter-spacing|padding(?:-[\w-]+)?|appearance)\s*:/u;

function cssCode(text) {
  return text.replace(/\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/gu, ' ')
    .replace(/\\([0-9a-f]{1,6})(?:\r\n|[ \t\r\n\f])?|\\([^\r\n\f])/giu, (_, hex, char) => {
      const point = Number.parseInt(hex, 16);
      return char ?? (point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '\uFFFD');
    });
}

const normalize = value => value.trim().replace(/\s+/gu, ' ');

export function designTokenOverrides(text, centralVariables, compareValues = false) {
  const css = cssCode(text);
  const findings = [];
  for (const match of css.matchAll(/(--[\w-]+)\s*:([^;{}]*)/gu)) {
    const name = match[1];
    if ((centralVariables?.has(name) ?? false) || (sharedVariable.test(name) && !placementInputs.has(name))) {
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

export function checkChangedDesignStyles({ repository, root, revision, base, git, ci = false }) {
  const entry = JSON.parse(readFileSync(matrixUrl, 'utf8')).consumers.find(row => row.repository === repository);
  if (!entry || entry.kind === 'headless') return;
  if (ci) {
    base = text(git(root, ['merge-base', revision, 'refs/remotes/origin/main'])).trim();
    if (base === revision) base = text(git(root, ['rev-parse', revision + '^'])).trim();
  }
  if (!/^[a-f0-9]{40}$/u.test(base ?? '')) throw new Error('fleet-reuse: exact design comparison base required');
  const authored = new Set(entry.ownedStylesheets);
  const selected = (filter, names) => text(git(root, ['diff', '--name-only', '-z', '--no-renames',
    '--diff-filter=' + filter, base, revision, '--', ...names])).split('\0').filter(Boolean);
  const isProjectedMatch = path => {
    const source = entry.projectedCss?.[path];
    if (!source) return false;
    try {
      return Buffer.from(git(root, ['show', `${revision}:${path}`])).equals(Buffer.from(git(root, ['show', `${revision}:${source}`])));
    } catch { return false; }
  };
  const added = selected('A', ['*.css']).filter(path => !Object.hasOwn(entry.deliveredCss ?? {}, path) && !isProjectedMatch(path));
  const changed = authored.size ? selected('MT', [...authored]) : [];
  for (const path of new Set([...added, ...changed])) {
    const current = designTokenOverrides(text(git(root, ['show', `${revision}:${path}`])), undefined, true);
    const inherited = added.includes(path) ? [] : designTokenOverrides(text(git(root, ['show', `${base}:${path}`])), undefined, true);
    for (const finding of current) {
      const index = inherited.indexOf(finding);
      if (index === -1) throw new Error(`fleet-reuse: ${repository} ${finding} in ${path}`);
      inherited.splice(index, 1);
    }
  }
}
