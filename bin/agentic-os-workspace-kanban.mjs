/** Local Git-backed Kanban task writes; no checkout, push, or request-supplied actor. */
import { createHash } from 'node:crypto';
import { hostname, userInfo } from 'node:os';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { acquireOperationLock, atomicAdvanceRef, commonDir, finishOperationLock, headSha, git, observeGit } from '../src/git.mjs';

const BOARD = '.todo/docs/kanban.md', RECEIPTS = '.todo/.agentic-os/kanban-operations';
const SHA = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/u, REQUIRED = ['id','type','status','priority','owner_profile','worker_process','target_profile','context_refs','acceptance','evidence','next_action'];
const STATUSES = ['triage','backlog','ready','doing','blocked','review','done'];
const FAIL = reason => { throw Object.assign(new Error(`blocked-workspace-kanban-${reason}`), { reason }); };
const hash = value => createHash('sha256').update(value).digest('hex');
const readGit = (root, args, options = {}) => observeGit(args, { cwd: root, maxBuffer: 65536, ...options });
function actor() {
  try {
    const user = userInfo(), host = hostname(), uid = Number.isSafeInteger(user.uid) ? String(user.uid) : user.username;
    if (!user.username || !host || !uid || /[\r\n\0]/u.test(`${user.username}${host}${uid}`)) FAIL('actor-unavailable');
    const digest = hash(JSON.stringify({ username: user.username, uid, host }));
    return { digest, ref: `refs/agentic-os/workspace-kanban/${digest}` };
  } catch { FAIL('actor-unavailable'); }
}
function blob(root, revision) {
  const entry = readGit(root, ['ls-tree', revision, '--', BOARD]);
  const match = entry.match(/^100644 blob ([a-f0-9]{40}(?:[a-f0-9]{24})?)\t(.+)$/u);
  if (!match || match[2] !== BOARD) FAIL('board-file');
  const size = Number(readGit(root, ['cat-file', '-s', match[1]]));
  if (!Number.isSafeInteger(size) || size < 1 || size > 65536) FAIL('byte-budget');
  const bytes = readGit(root, ['cat-file', 'blob', match[1]], { binary: true, maxBuffer: size + 1 });
  if (!Buffer.isBuffer(bytes) || bytes.length !== size) FAIL('blob-size');
  let content;
  try { content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { FAIL('utf8'); }
  if (content.includes('\0')) FAIL('binary-content');
  return { sourceBlob: match[1], byteLength: size, content, bytes };
}
function commitBinding(root, revision) {
  const message = readGit(root, ['show', '-s', '--format=%B', revision]);
  const actorDigest = message.match(/^Task-Actor-Digest: ([a-f0-9]{64})$/mu)?.[1];
  const baseRevision = message.match(/^Task-Base-Revision: ([a-f0-9]{40}(?:[a-f0-9]{24})?)$/mu)?.[1];
  if (!actorDigest || !baseRevision) FAIL('local-ref-binding');
  return { actorDigest, baseRevision };
}
export function readKanbanContext({ configRevision, remoteRevision, sourceRef, sourceRoot }) {
  const identity = actor(), liveRemote = headSha(sourceRef, sourceRoot);
  if (!SHA.test(remoteRevision ?? '') || liveRemote !== remoteRevision) FAIL('source-drift');
  const localRevision = headSha(identity.ref, sourceRoot);
  const binding = localRevision ? commitBinding(sourceRoot, localRevision) : null;
  if (binding && binding.actorDigest !== identity.digest) FAIL('local-ref-owner');
  const baseRevision = binding?.baseRevision ?? remoteRevision;
  if (localRevision && readGit(sourceRoot, ['merge-base', '--is-ancestor', baseRevision, localRevision], { allowFail: true }) === null)
    FAIL('local-ref-base');
  const selectedRevision = localRevision ?? remoteRevision, board = blob(sourceRoot, selectedRevision);
  return { sourceRoot, sourceRef, remoteRevision, sourceRevision: selectedRevision, baseRevision,
    localRef: identity.ref, actorDigest: identity.digest,
    snapshot: { schema: 'agentic-os/workspace-kanban-snapshot/v2', status: 'available',
      configRevision, sourceRevision: selectedRevision, baseRevision, sourcePath: BOARD,
      sourceBlob: board.sourceBlob, contentSha256: hash(board.bytes), byteLength: board.byteLength,
      freshness: { status: localRevision ? (baseRevision === remoteRevision ? 'local-unpublished' : 'stale-local') : 'offline-local', remoteRevision: null },
      content: board.content, ...cycleState(board.content), grantsAuthority: false } };
}
function table(content) {
  if (content.includes('\r')) FAIL('line-ending');
  const lines = content.split('\n'), start = lines.indexOf('## Task Rows'), end = lines.indexOf('## Ledger Projection', start + 1);
  if (start < 0 || end <= start) FAIL('task-table');
  const rows = [];
  for (let i = start + 1; i < end; i++) if (lines[i].startsWith('|')) {
    const cells = lines[i].replace(/^\|/u, '').replace(/\|$/u, '').split(/(?<!\\)\|/u).map(value => value.trim());
    if (!cells.length || cells.some(value => value.includes('\n'))) FAIL('task-row');
    rows.push({ index: i, cells, line: lines[i] });
  }
  const header = rows[0]?.cells;
  if (!header || REQUIRED.some(field => !header.includes(field)) || rows[1]?.cells.length !== header.length
    || rows[1].cells.some(cell => !/^:?-{3,}:?$/u.test(cell))) FAIL('task-header');
  const data = rows.slice(2);
  if (data.some(row => row.cells.length !== header.length)) FAIL('task-row-width');
  return { lines, start, end, header, data };
}
const canonical = value => JSON.stringify(value, (_, child) => child && !Array.isArray(child) && typeof child === 'object'
  ? Object.fromEntries(Object.entries(child).sort(([a], [b]) => a.localeCompare(b))) : child);
function cleanCell(value) {
  if (typeof value !== 'string' || Buffer.byteLength(value) > 4096 || /[\u0000-\u001f\u007f]/u.test(value)) FAIL('cell-value');
  return value.replace(/(?<!\\)\|/gu, '&#124;');
}
const isoDay = value => /^\d{4}-\d{2}-\d{2}$/u.test(value ?? '') && new Date(`${value}T00:00:00Z`).toJSON()?.slice(0, 10) === value;
export function cycleHeader(content) {
  const head = content.split(/^## Task Rows$/mu)[0], get = key => head.match(new RegExp(`^${key}: (\\S+)$`, 'mu'))?.[1];
  const id = get('cycle'), start = get('cycle_start'), end = get('cycle_end');
  if (id === undefined && start === undefined && end === undefined) return null;
  if (!id || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u.test(id) || !isoDay(start) || !isoDay(end) || start > end) FAIL('task-cycle');
  return { id, start, end };
}
const cycleState = content => { try { return { cycle: cycleHeader(content) }; } catch (e) { return { cycle: null, cycleError: e.message }; } };
const declaredCycle = content => { try { return cycleHeader(content); } catch { return null; } };
function cycleCell(parsed, value, create) {
  const declared = declaredCycle(parsed.lines.join('\n'))?.id ?? null;
  if (value === '' ? !(create || declared) : value !== declared) FAIL('task-cycle');
}
function editBoard(content, request) {
  const parsed = table(content), idIndex = parsed.header.indexOf('id'), id = request.operation === 'create' ? request.row?.id : request.id;
  const matches = parsed.data.filter(row => row.cells[idIndex] === id);
  if (matches.length > 1 || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u.test(id ?? '')) FAIL('task-id');
  const byId = matches[0];
  let operation, oldRevision = null, nextLine;
  if (request.operation === 'create') {
    if (!request.row || Object.keys(request.row).sort().join('\0') !== [...parsed.header].sort().join('\0') || byId) FAIL('task-create');
    if (!Number.isSafeInteger(request.row.priority) || request.row.priority < 0 || request.row.priority > 5) FAIL('task-priority');
    const cells = parsed.header.map(key => key === 'priority' ? String(request.row[key]) : cleanCell(request.row[key]));
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u.test(id) || !['task','handoff','sync'].includes(request.row.type)
      || !STATUSES.includes(request.row.status)
      || !request.row.owner_profile || !request.row.acceptance
      || parsed.header.includes('title') && (typeof request.row.title !== 'string' || !request.row.title.trim())) FAIL('task-fields');
    if (parsed.header.includes('cycle')) cycleCell(parsed, request.row.cycle, true);
    nextLine = `| ${cells.join(' | ')} |`; operation = 'create';
  } else if (request.operation === 'update') {
    if (!byId || !request.patch || !Object.keys(request.patch).length
      || Object.keys(request.patch).some(key => !['status','priority','owner_profile','worker_process','target_profile','context_refs','acceptance','evidence','next_action','title','cycle'].includes(key)
        || ['title','cycle'].includes(key) && !parsed.header.includes(key))) FAIL('task-update');
    oldRevision = hash(byId.line);
    if (request.expectedRowRevision !== oldRevision) FAIL('stale-row');
    const cells = [...byId.cells];
    for (const [key, value] of Object.entries(request.patch)) {
      if (key === 'status' && !STATUSES.includes(value)) FAIL('task-status');
      if (key === 'title' && (typeof value !== 'string' || !value.trim())) FAIL('task-fields');
      if (key === 'cycle') cycleCell(parsed, value, false);
      if (key === 'priority' && (!Number.isSafeInteger(value) || value < 0 || value > 5)) FAIL('task-priority');
      cells[parsed.header.indexOf(key)] = key === 'priority' ? String(value) : cleanCell(value);
    }
    nextLine = `| ${cells.join(' | ')} |`; parsed.lines[byId.index] = nextLine; operation = 'update';
  } else FAIL('operation');
  if (request.operation === 'create') parsed.lines.splice((parsed.data.at(-1)?.index ?? parsed.start + 2) + 1, 0, nextLine);
  const rowRevision = hash(nextLine);
  return { content: parsed.lines.join('\n'), operation, id, rowRevision, previousRowRevision: oldRevision };
}
function receiptPath(key) { return `${RECEIPTS}/${key}.json`; }
function storedReceipt(root, revision, path) {
  const entry = readGit(root, ['ls-tree', revision, '--', path], { allowFail: true });
  if (!entry) return null;
  if (!entry.startsWith('100644 blob ')) FAIL('idempotency-record');
  const value = JSON.parse(readGit(root, ['show', `${revision}:${path}`], { maxBuffer: 16384 }));
  const committedAt = readGit(root, ['log', '-1', '--format=%H', revision, '--', path]);
  if (value.schema !== 'agentic-os/workspace-kanban-operation/v1' || !/^[a-f0-9]{64}$/u.test(value.actorDigest ?? '')
    || !/^[a-f0-9]{64}$/u.test(value.idempotencyDigest ?? '') || !/^[a-f0-9]{64}$/u.test(value.requestDigest ?? '')
    || !value.result || !SHA.test(committedAt ?? '')) FAIL('idempotency-record');
  return { value, committedAt };
}
function commitTree(context, parent, boardBytes, receiptBytes, path) {
  const directory = mkdtempSync(join(commonDir(context.sourceRoot), 'agentic-os-kanban-index-'));
  const index = join(directory, 'index'), env = { GIT_INDEX_FILE: index };
  try {
    git(['read-tree', parent], { cwd: context.sourceRoot, env });
    const boardBlob = git(['hash-object', '-w', '--stdin'], { cwd: context.sourceRoot, input: boardBytes });
    const receiptBlob = git(['hash-object', '-w', '--stdin'], { cwd: context.sourceRoot, input: receiptBytes });
    git(['update-index', '--add', '--cacheinfo', `100644,${boardBlob},${BOARD}`], { cwd: context.sourceRoot, env });
    git(['update-index', '--add', '--cacheinfo', `100644,${receiptBlob},${path}`], { cwd: context.sourceRoot, env });
    return git(['write-tree'], { cwd: context.sourceRoot, env });
  } finally { rmSync(directory, { recursive: true, force: true }); }
}
export function writeKanbanTask(context, request) {
  const lock = acquireOperationLock('agentic-os-workspace-kanban', context.sourceRoot);
  if (!lock) FAIL('busy');
  let result, error;
  try {
    const owner = actor(), expectedKeys = request?.operation === 'create'
      ? ['expectedRowRevision','expectedSourceRevision','idempotencyKey','operation','row']
      : ['expectedRowRevision','expectedSourceRevision','id','idempotencyKey','operation','patch'];
    if (!request || Object.keys(request).sort().join('\0') !== expectedKeys.sort().join('\0') || owner.ref !== context.localRef) FAIL('request');
    if (!SHA.test(request.expectedSourceRevision ?? '') || request.operation === 'update' && !SHA.test(request.expectedRowRevision ?? '')
      || request.operation === 'create' && request.expectedRowRevision !== null || typeof request.idempotencyKey !== 'string'
      || request.idempotencyKey.length < 16 || request.idempotencyKey.length > 128 || /[^A-Za-z0-9._:-]/u.test(request.idempotencyKey)) FAIL('request');
    const key = hash(request.idempotencyKey), path = receiptPath(key), digest = hash(canonical(request));
    const previous = context.snapshot.sourceRevision === context.remoteRevision ? null : storedReceipt(context.sourceRoot, context.snapshot.sourceRevision, path);
    if (previous) {
      if (previous.value.actorDigest !== owner.digest || previous.value.idempotencyDigest !== key
        || previous.value.requestDigest !== digest) FAIL('idempotency-conflict');
      result = { ...previous.value.result, sourceRevision: previous.committedAt };
    } else {
      const liveLocal = headSha(context.localRef, context.sourceRoot), liveRemote = headSha(context.sourceRef, context.sourceRoot);
      const expectedLocal = context.snapshot.sourceRevision === context.remoteRevision ? null : context.snapshot.sourceRevision;
      if (liveLocal !== expectedLocal || liveRemote !== context.remoteRevision
        || context.baseRevision !== context.remoteRevision || request.expectedSourceRevision !== context.snapshot.sourceRevision) FAIL('stale-source');
      if (readGit(context.sourceRoot, ['status', '--porcelain=v1', '--untracked-files=all', '--', BOARD])) FAIL('source-worktree-dirty');
      if (request.operation === 'create' && request.expectedRowRevision !== null) FAIL('stale-row');
      const changed = editBoard(context.snapshot.content, request);
      const stored = { schema: 'agentic-os/workspace-kanban-operation/v1', actorDigest: owner.digest,
        idempotencyDigest: key, requestDigest: digest, expectedSourceRevision: request.expectedSourceRevision,
        expectedRowRevision: request.expectedRowRevision, result: { status: 'committed', operation: changed.operation, id: changed.id,
          baseRevision: context.baseRevision, rowRevision: changed.rowRevision,
          previousRowRevision: changed.previousRowRevision, grantsAuthority: false } };
      const receiptBytes = Buffer.from(`${JSON.stringify(stored)}\n`), tree = commitTree(context,
        context.snapshot.sourceRevision, Buffer.from(changed.content), receiptBytes, path);
      const candidate = git(['-c','commit.gpgSign=false','commit-tree',tree,'-p',context.snapshot.sourceRevision,
        '-m',`workspace kanban task ${changed.operation}`,'-m',`Task-Actor-Digest: ${owner.digest}\nTask-Base-Revision: ${context.baseRevision}`],
      { cwd: context.sourceRoot, env: { GIT_AUTHOR_NAME:'Agentic OS Local', GIT_AUTHOR_EMAIL:`task-${owner.digest.slice(0,16)}@agentic-os.invalid`,
        GIT_COMMITTER_NAME:'Agentic OS Local', GIT_COMMITTER_EMAIL:`task-${owner.digest.slice(0,16)}@agentic-os.invalid` } });
      if (!SHA.test(candidate)) FAIL('candidate');
      atomicAdvanceRef(context.localRef, candidate, liveLocal ?? '0'.repeat(candidate.length),
        [[context.sourceRef, liveRemote]], context.sourceRoot);
      result = { ...stored.result, sourceRevision: candidate };
    }
  } catch (caught) { error = caught; }
  return finishOperationLock(lock, { label: 'workspace-kanban', result, error });
}
