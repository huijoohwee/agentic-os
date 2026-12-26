import { execFileSync } from 'node:child_process';

const sha = /^[a-f0-9]{40}$/u;
const safePath = /^(?!\/)(?!.*(?:^|\/)\.{1,2}(?:\/|$))[a-zA-Z0-9_.][a-zA-Z0-9_./-]*$/u;
const archive = 'https://codeload.github.com/huijoohwee/agentic-os/tar.gz/';

export function ownerPackageRevision(manifest) {
  const spec = manifest.devDependencies?.['agentic-os'];
  const revision = typeof spec === 'string' && spec.startsWith(archive) ? spec.slice(archive.length)
    : typeof spec === 'string' && spec.startsWith('github:huijoohwee/agentic-os#')
      ? spec.slice('github:huijoohwee/agentic-os#'.length) : '';
  return sha.test(revision) ? revision : null;
}

function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', timeout: 120_000,
    maxBuffer: 8_000_000, stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
}

// A conservative superset of npm archive inputs and the actions consumed by
// the pin reconciler. Unknown package patterns take the full preparation path.
export function ownerInputPaths(manifest, rootNames = []) {
  if (!Array.isArray(manifest.files) || !manifest.files.length
    || manifest.bundleDependencies || manifest.bundledDependencies
    || manifest.files.some(path => typeof path !== 'string' || !safePath.test(path)
      || path.split('/').some(part => !part))) return null;
  const bins = typeof manifest.bin === 'string' ? [manifest.bin] : Object.values(manifest.bin ?? {});
  const automatic = [manifest.main, ...bins].filter(Boolean).map(path => typeof path === 'string' ? path.replace(/^\.\//u, '') : '');
  if (automatic.some(path => !safePath.test(path))) return null;
  const parents = [...manifest.files, ...automatic].flatMap(path => {
    const parts = path.split('/');
    return parts.slice(0, -1).flatMap((_, index) =>
      ['.npmignore', '.gitignore', '.gitattributes'].map(name => parts.slice(0, index + 1).join('/') + '/' + name));
  });
  return [...new Set([
    ...manifest.files, ...automatic, ...parents, 'package.json', 'package-lock.json', 'npm-shrinkwrap.json',
    '.npmignore', '.gitignore', '.npmrc', '.gitattributes',
    '.github/actions/owner-reuse', '.github/actions/fleet-reuse',
    ...rootNames.filter(name => /^(?:readme|license|licence|copying)(?:\.|$)/iu.test(name)),
  ])].sort();
}

export function changedOwnerInputs(root, prior, target) {
  if (![prior, target].every(value => sha.test(value ?? ''))) return null;
  try {
    const manifest = JSON.parse(git(root, ['show', target + ':package.json']));
    const names = [prior, target].flatMap(revision => git(root, ['ls-tree', '--name-only', revision]).split('\n'));
    const paths = ownerInputPaths(manifest, names);
    if (!paths) return null;
    // Consumers install the Git archive, so export-ignored files never reach them.
    const changed = git(root, ['--attr-source=' + target, 'diff', '--no-renames', '--name-only', '-z', prior, target, '--',
      ...paths.map(path => ':(literal)' + path), ':(exclude,attr:export-ignore)']);
    return changed ? changed.split('\0').filter(Boolean) : [];
  } catch {
    // Missing objects or an unsupported source layout require full preparation.
    return null;
  }
}
