import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { git } from '../../src/git.mjs';

export const WORKSPACE_OWNER = 'github.com/huijoohwee/agentic-os';
export function enrollFixtureWorkspace(root) {
  const parent = dirname(root), source = join(parent, '.workspace'), remote = join(parent, 'workspace.git');
  const run = (cwd, args) => git(args, { cwd });
  mkdirSync(source);
  run(source, ['init', '--quiet', '--initial-branch=main']);
  run(source, ['config', 'user.name', 'Workspace Test']);
  run(source, ['config', 'user.email', 'workspace@example.invalid']);
  for (const role of ['.memory', '.todo', '.artifacts']) {
    mkdirSync(join(source, role)); writeFileSync(join(source, role, 'fixture.txt'), role + '\n');
  }
  mkdirSync(join(source, '.todo/docs')); writeFileSync(join(source, '.todo/docs/TODO.md'), '# Planning\n');
  run(source, ['add', '.']); run(source, ['commit', '--quiet', '-m', 'workspace fixture']);
  run(parent, ['init', '--quiet', '--bare', remote]);
  run(remote, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
  run(source, ['remote', 'add', 'origin', remote]); run(source, ['push', '--quiet', '-u', 'origin', 'main']);
  const contract = { schema: 'agentic-os/workspace/v2', remote, branch: 'main', sources: {
    memory: { path: '.memory', directory: 'records' }, todo: { path: '.todo', entry: 'docs/TODO.md' },
    artifacts: { path: '.artifacts' } } };
  writeFileSync(join(root, '.agentic-os-workspace.json'), JSON.stringify(contract));
  run(root, ['config', '--local', 'agentic-os.workspaceRoot', '../.workspace']);
}
