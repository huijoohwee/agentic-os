import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { readmitLocalLane } from '../bin/agentic-os-local.mjs'
import { get, put } from '../src/lane-records.mjs'
import { withFileTransport } from '../src/git-tracked.mjs'

for (const condition of ['disjoint', 'overlap', 'published']) {
  test(`local lane readmission preserves the candidate and handles ${condition}`, async t => {
    const temp = realpathSync(mkdtempSync(join(tmpdir(), 'local-readmit-')))
    t.after(() => rmSync(temp, { recursive: true, force: true }))
    const root = join(temp, 'repo'), directory = join(temp, 'origin.git'), lane = join(temp, 'lane')
    const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    git(temp, 'init', '-b', 'main', root)
    git(temp, 'init', '--bare', directory)
    git(root, 'config', 'user.name', 'Tests')
    git(root, 'config', 'user.email', 'test@example.invalid')
    git(root, 'remote', 'add', 'origin', directory)
    const commit = (cwd, file, value) => {
      writeFileSync(join(cwd, file), value)
      git(cwd, 'add', file)
      git(cwd, 'commit', '-m', 'Update ' + file)
      return git(cwd, 'rev-parse', 'HEAD')
    }
    const original = commit(root, 'package.json', '{}\n')
    const ref = 'agent/test/local-readmit'
    git(root, 'worktree', 'add', '-b', ref, lane, original)
    const file = condition === 'overlap' ? 'package.json' : 'README.md'
    const base = commit(root, file, 'protected\n')
    git(root, 'push', 'origin', 'main')
    git(lane, 'merge', '--ff-only', 'main')
    const head = commit(lane, 'package.json', '{"private":true}\n')
    if (condition === 'published') git(lane, 'push', 'origin', ref)
    const profile = { canonical: { localRef: 'refs/heads/main', remoteRef: 'refs/remotes/origin/main' } }
    await withFileTransport(async () => {
      put({ ref, device: 'test', scope: 'local-readmit', state: 'active', worktree: lane, pr: null,
        base: profile.canonical.remoteRef, baseSha: original, writePaths: ['package.json'],
        createdAt: new Date(0).toISOString() }, root)
      const readmit = () => readmitLocalLane({ root, directory, profile, ref, head, base })
      if (condition === 'disjoint') assert.equal(readmit().state, 'readmitted')
      else assert.throws(readmit, /identity differs|stay reserved and disjoint/)
      assert.equal(get(ref, root).baseSha, condition === 'disjoint' ? base : original)
      assert.equal(git(lane, 'rev-parse', 'HEAD'), head)
    }, { url: directory, directory })
  })
}
