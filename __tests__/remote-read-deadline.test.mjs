import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, readdirSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { git, gitBlobOid } from '../src/git-tracked.mjs';
import { REMOTE_READ_TIMEOUT_MS } from '../bin/agentic-os-git-read.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'remote-read-deadline-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const marker = join(root, 'pids.json');
  const source = join(root, 'fake.mjs');
  writeFileSync(source, `import {spawn} from 'node:child_process';
import {writeFileSync} from 'node:fs';
const mode=process.env.READ_MODE;
if(mode==='success'){process.stdout.write('abc\\trefs/heads/main\\n');process.exit(0)}
if(mode==='failure'){process.stdout.write('partial');process.stderr.write('denied');process.exit(7)}
process.on('SIGTERM',()=>{});
const child=spawn(process.execPath,['-e','process.on("SIGTERM",()=>{});setInterval(()=>{},1000)'],{stdio:'inherit'});
writeFileSync(process.env.READ_MARKER,JSON.stringify([process.pid,child.pid]));
process.stdout.write(mode==='overflow'?'x'.repeat(65537):'abc\\trefs/heads/main\\n');
if(mode==='leader-exit')process.exit(0);
setInterval(()=>{},1000);
`);
  const quote = value => `'${value.replaceAll("'", "'\\''")}'`;
  writeFileSync(join(root, 'git'), `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(source)}\n`, { mode: 0o755 });
  // The deadline includes two Node startups; retain enough room for a loaded full suite.
  return { marker, run: (mode, timeout = 2000) => git(['ls-remote', '--refs', '--', 'unused'], {
    cwd: root, remoteReadTimeoutMs: timeout, maxBuffer: 65536,
    env: { PATH: `${root}:${process.env.PATH}`, READ_MODE: mode, READ_MARKER: marker },
  }) };
}
const posix = { skip: process.platform === 'win32' };

test('remote read deadline preserves success and discards output on ordinary failure', posix, t => {
  const f = fixture(t);
  assert.equal(f.run('success'), 'abc\trefs/heads/main');
  assert.throws(() => f.run('failure'), error => error.name === 'GitError'
    && error.stderr === 'denied' && !error.message.includes('partial'));
  assert.equal(REMOTE_READ_TIMEOUT_MS, 15000);
});

for (const mode of ['hang', 'overflow', 'leader-exit']) test(`remote read ${mode} kills the transport tree and returns no partial evidence`, posix, async t => {
  const f = fixture(t), started = Date.now();
  assert.throws(() => f.run(mode), error => error.name === 'GitError'
    && /timed out|byte limit/u.test(error.stderr) && !error.stderr.includes('refs/heads/main'));
  assert.ok(Date.now() - started < 5000, 'a blocked read must not wait for the transport connection timeout');
  const pids = JSON.parse(readFileSync(f.marker, 'utf8'));
  await new Promise(resolve => setTimeout(resolve, 50));
  for (const pid of pids) {
    const result = spawnSync('ps', ['-p', String(pid), '-o', 'stat='], { encoding: 'utf8' });
    assert.ok(result.status !== 0 || result.stdout.trim().startsWith('Z'), `transport process ${pid} remains live`);
  }
});

test('invalid deadlines fail before a transport is started', posix, t => {
  const f = fixture(t);
  for (const timeout of [0, -1, 99, 15001, 1.5, NaN, Infinity, null, '750']) {
    assert.throws(() => f.run('hang', timeout), /invalid remote read deadline/u);
  }
  assert.equal(existsSync(f.marker), false);
});

/** A git stand-in that reports how stdin arrived, or never finishes. */
function inputFixture(t, mode) {
  const root = mkdtempSync(join(tmpdir(), 'git-input-deadline-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const temporary = join(root, 'tmp'), marker = join(root, 'pid'), previous = process.env.TMPDIR;
  mkdirSync(temporary); process.env.TMPDIR = temporary;
  t.after(() => { if (previous === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = previous; });
  writeFileSync(join(root, 'git'), mode === 'hang' ? `#!/bin/sh\necho $$ > '${marker}'\nexec sleep 30\n`
    : mode === 'failure' ? "#!/bin/sh\ncat >/dev/null\necho denied >&2\nexit 7\n"
      : '#!/bin/sh\nif [ -f /dev/stdin ]; then echo file; else echo pipe; fi\nwc -c\n', { mode: 0o755 });
  return { marker, spooled: () => readdirSync(temporary), run: (input, options = {}) => git(['hash-object', '--stdin'], {
    cwd: root, input, env: { PATH: `${root}:${process.env.PATH}` }, ...options }) };
}

test('large Git input arrives whole from a private file and leaves nothing behind', posix, t => {
  const f = inputFixture(t, 'report');
  for (const [input, kind, bytes] of [['', 'pipe', 0], ['x'.repeat(4096), 'pipe', 4096], ['x'.repeat(4097), 'file', 4097],
    ['é'.repeat(3000), 'file', 6000], [Buffer.alloc(400_000, 1), 'file', 400_000]])
    assert.deepEqual(f.run(input).split(/\s+/u), [kind, String(bytes)]);
  assert.deepEqual(f.spooled(), []);
});

test('real Git hashes piped and spooled input exactly', t => {
  for (const size of [0, 1, 4096, 4097, 307_426]) {
    const bytes = Buffer.alloc(size, 97);
    const oid = git(['hash-object', '--stdin'], { input: bytes });
    assert.equal(oid, gitBlobOid(bytes, oid));
  }
});

for (const size of [10, 307_426]) test(`a Git command that never finishes with ${size} input bytes is stopped and named`, posix, async t => {
  const f = inputFixture(t, 'hang'), started = Date.now();
  assert.throws(() => f.run(Buffer.alloc(size, 97), { inputTimeoutMs: 1500 }), error => error.name === 'GitError'
    && /timed out after 1500ms; a write may have completed/u.test(error.message));
  assert.ok(Date.now() - started < 10_000);
  assert.deepEqual(f.spooled(), []);
  await new Promise(resolve => setTimeout(resolve, 50));
  const state = spawnSync('ps', ['-p', readFileSync(f.marker, 'utf8').trim(), '-o', 'stat='], { encoding: 'utf8' });
  assert.ok(state.status !== 0 || state.stdout.trim().startsWith('Z'), 'the stopped command remains live');
});

test('Git input keeps ordinary failures and refuses invalid deadlines', posix, t => {
  const f = inputFixture(t, 'failure');
  for (const size of [10, 5000]) assert.throws(() => f.run('x'.repeat(size)),
    error => error.name === 'GitError' && error.status === 7 && error.stderr === 'denied\n');
  for (const timeout of [0, 99, 60_001, 1.5, NaN, Infinity, null, '750'])
    assert.throws(() => f.run('x', { inputTimeoutMs: timeout }), /invalid Git input deadline/u);
  assert.deepEqual(f.spooled(), []);
});
