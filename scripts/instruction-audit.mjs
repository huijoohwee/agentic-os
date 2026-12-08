#!/usr/bin/env node
/** Build a deterministic inventory of tracked Markdown instruction sources. */
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TextDecoder } from 'node:util';

export const INVENTORY_SCHEMA = 'agentic-os/instruction-inventory/v1';
export const CLASSIFICATION_NOTE = 'Claim classes are heuristic; read the source text at each path and line.';
const MARKDOWN = /\.(?:md|mdx|mdc)$/iu;
const RULE_PATH = /(?:^|\/)(?:AGENTS\.md|[^/]*(?:rules?|policy|workflow|contract|prompt)[^/]*\.(?:md|mdx|mdc))$/iu;
const SPEC_PATH = /(?:^|\/)[^/]*(?:architecture|spec|prd|tad|adr|mvp|gtm)[^/]*\.(?:md|mdx|mdc)$/iu;
const TYPE_CLAIM = /\b(?:api|interface|type|schema|field|property|argument|parameter|return type)\b|\b(?:Record|Result|Promise|Map|Set|Array)<[^>]+>/iu;
const ACTION_CLAIM = /^(?:please\s+)?(?:always|never|must\b|should\b|shall\b|do not\b|don't\b|use\b|run\b|read\b|write\b|keep\b|add\b|remove\b|avoid\b|prefer\b|choose\b|ensure\b|verify\b|check\b|test\b|validate\b|preserve\b|return\b|include\b|exclude\b|load\b|call\b|fix\b|ask\b|stop\b|fail\b|provide\b|document\b|report\b|batch\b|reuse\b|delete\b|replace\b|install\b|pin\b|declare\b|measure\b|confirm\b)/iu;
const MODAL_CLAIM = /\b(?:must|must not|should|should not|shall|shall not|required|forbidden|never|always|requires?)\b/iu;
const ENFORCEMENT_SIGNAL = /\b(?:npm\s+(?:run|test|exec)|node\s+(?:--test|scripts?\/)|git\s+(?:status|diff|check|rev-parse|ls-files)|(?:\d+)\s*(?:bytes?|kb|mb|lines?|tokens?|minutes?|seconds?|hours?|modules?|files?|\bl\b)|exact(?:ly)?\s+(?:\d+|bytes?|sha|digest|path|file)|(?:file|path|schema|frontmatter|line|byte|size|budget|limit|cap|test|lint|check|validation|regex)|unvalidated\s+input)\b/iu;
const INLINE_CODE = /`[^`]+`/u;

export function parseOptions(args, cwd = process.cwd()) {
  let root = resolve(cwd);
  let seenRoot = false;
  let compact = false;
  for (const arg of args) {
    if (arg === '--compact') {
      if (compact) throw new Error('duplicate --compact option');
      compact = true;
      continue;
    }
    if (!arg.startsWith('--root=')) throw new Error(`unknown option: ${arg}`);
    if (seenRoot) throw new Error('duplicate --root option');
    seenRoot = true;
    const value = arg.slice('--root='.length);
    if (!value || !isAbsolute(value)) throw new Error('--root must be an absolute path');
    root = resolve(value);
  }
  return { root, compact };
}

export function parseRootArgs(args, cwd = process.cwd()) {
  return parseOptions(args, cwd).root;
}

function trackedMarkdown(root) {
  let output;
  try {
    output = execFileSync('git', ['ls-files', '-z'], { cwd: root, maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (error) {
    throw new Error(`cannot list tracked files with git ls-files: ${error.message}`);
  }
  return output.toString('utf8').split('\0').filter((path) => MARKDOWN.test(path)).sort(comparePaths);
}

function comparePaths(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function classifyFamily(path) {
  const normalized = path.replaceAll('\\', '/');
  if (/(?:^|\/)skills\//iu.test(normalized)) return 'skill';
  if (normalized.startsWith('.cursor/rules/') || /\/.cursor\/rules\//iu.test(normalized)
    || RULE_PATH.test(normalized) || /\.mdc$/iu.test(normalized)) return 'rule';
  if (SPEC_PATH.test(normalized)) return 'architecture/spec';
  return 'other';
}

function isFrontmatter(lines, index) {
  return index === 0 && lines[0]?.replace(/\r$/u, '').trim() === '---';
}

function isFenceStart(line) {
  return line.match(/^ {0,3}(`{3,}|~{3,})/u)?.[1] ?? null;
}

function closesFence(line, marker) {
  const char = marker[0];
  const run = char === '`' ? /`+/u : /~+/u;
  const match = line.match(/^ {0,3}(`+|~+)\s*$/u)?.[1];
  return Boolean(match && match[0] === char && match.length >= marker.length && run.test(match));
}

function claimText(line) {
  return line.trim().replace(/^(?:[-*+]\s+|\d+[.)]\s+)/u, '').trim();
}

export function classifyClaim(text) {
  if (TYPE_CLAIM.test(text) || INLINE_CODE.test(text) && /\b(?:is|accepts?|returns?|exposes?|has|uses?)\b/iu.test(text))
    return 'restates-code-or-types';
  if (ENFORCEMENT_SIGNAL.test(text) || MODAL_CLAIM.test(text))
    return 'mechanically-enforceable';
  return 'irreducible-judgment';
}

function actionable(line) {
  const text = claimText(line);
  return Boolean(text) && (TYPE_CLAIM.test(text) || ACTION_CLAIM.test(text) || MODAL_CLAIM.test(text));
}

export function extractClaims(source) {
  const lines = source.split('\n');
  const claims = [];
  let index = 0;
  if (isFrontmatter(lines, 0)) {
    index = 1;
    while (index < lines.length && lines[index].replace(/\r$/u, '').trim() !== '---') index += 1;
    if (index < lines.length) index += 1;
  }
  let fence = null;
  for (; index < lines.length; index += 1) {
    const raw = lines[index].replace(/\r$/u, '');
    if (fence) {
      if (closesFence(raw, fence)) fence = null;
      continue;
    }
    const start = isFenceStart(raw);
    if (start) { fence = start; continue; }
    if (/^\s*#{1,6}\s/u.test(raw) || !actionable(raw)) continue;
    const text = raw;
    claims.push({ line: index + 1, text, class: classifyClaim(claimText(raw)) });
  }
  return claims;
}

function readMarkdown(root, path) {
  const fullPath = join(root, path);
  if (!lstatSync(fullPath).isFile()) throw new Error(`tracked Markdown path is not a regular file: ${path}`);
  const bytes = readFileSync(fullPath);
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new Error(`tracked Markdown file is not valid UTF-8: ${path}`); }
  return { bytes: bytes.byteLength, text };
}

export function buildInventory(root = process.cwd()) {
  const resolvedRoot = resolve(root);
  const files = trackedMarkdown(resolvedRoot).map((path) => {
    const { bytes, text } = readMarkdown(resolvedRoot, path);
    return { path, bytes, family: classifyFamily(path), claims: extractClaims(text) };
  });
  return { schema: INVENTORY_SCHEMA, claim_text: CLASSIFICATION_NOTE, files };
}

export function compactInventory(inventory) {
  return {
    schema: inventory.schema,
    claim_text: CLASSIFICATION_NOTE,
    files: inventory.files.map(({ path, bytes, family, claims }) => ({
      path, bytes, family, claims: claims.map(({ line, class: category }) => [line, category]),
    })),
  };
}

export function main(args = process.argv.slice(2), cwd = process.cwd()) {
  const options = parseOptions(args, cwd);
  const inventory = buildInventory(options.root);
  process.stdout.write(`${JSON.stringify(options.compact ? compactInventory(inventory) : inventory)}\n`);
  return 0;
}

const invokedPath = process.argv[1] && resolve(process.argv[1]);
if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href) {
  try { process.exitCode = main(); }
  catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
