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

// Packages this workflow also moves when a consumer pins GitHub's archive of a revision instead of the revision itself.
// Add one only after that consumer's own checks pass with it: its other archive pins stay where they are.
export const archivePackages = Object.freeze({
  'agentic-canvas-os': ['agentic-design-system'],
  'agentic-gateway': ['agentic-design-system'],
  'agentic-graph': ['agentic-design-system', '@agentic-base/views-react'],
});
// A package named differently from its repository. The catalog lists repositories, so this one moves only when the
// consumer's own step has selected a revision for it.
const repositoryOf = name => name === '@agentic-base/views-react' ? 'agentic-base' : name;
const archivePrefix = name => `https://codeload.github.com/huijoohwee/${repositoryOf(name)}/tar.gz/`;
function enrolledPackages(manifest, catalog, consumer) {
  const archives = Object.hasOwn(archivePackages, consumer) ? archivePackages[consumer] : [];
  return ['dependencies', 'devDependencies'].flatMap(section => Object.entries(manifest[section] ?? {})
    .filter(([name, spec]) => name !== 'agentic-os' && Object.hasOwn(catalog.pins, name) && typeof spec === 'string')
    .map(([name, spec]) => ({ name, section, spec, archive: archives.includes(name) && spec.startsWith(archivePrefix(name)) }))
    .filter(({ spec, archive }) => archive || spec.startsWith('github:'))
    .map(row => ({ ...row, prefix: row.archive ? archivePrefix(row.name) : `github:huijoohwee/${row.name}#` })));
}
export function enrolledPackageDrift(manifest, catalog, consumer) {
  return enrolledPackages(manifest, catalog, consumer).some(({ name, spec, prefix }) => spec !== prefix + catalog.pins[name]);
}

// npm locks an archive under its own URL with a checksum, and a Git dependency under the commit it cloned.
export const locksRevision = (entry, { archive, prefix }, revision) => archive
  ? entry?.resolved === prefix + revision && /^sha512-[A-Za-z0-9+/]{86}==$/u.test(entry.integrity ?? '')
  : Boolean(entry?.resolved?.endsWith('#' + revision));

// Advance exact packages enrolled in the same owner catalog as the OS pin.
export function planEnrolledPackages(manifest, lock, catalog, isAncestor, consumer) {
  const changes = [];
  for (const row of enrolledPackages(manifest, catalog, consumer)) {
    const { name, section, spec, prefix, archive } = row, target = catalog.pins[name];
    const prior = spec.startsWith(prefix) ? spec.slice(prefix.length) : '';
    if (!sha.test(prior) || !sha.test(target ?? '') || lock.packages?.['']?.[section]?.[name] !== spec
      || !locksRevision(lock.packages?.[`node_modules/${name}`], row, prior))
      throw new Error(`Invalid enrolled package pin: ${name}`);
    // Its own maintainers can move an archive pin before the catalog lists that revision. Leave it for a later round.
    if (prior === target || (archive && isAncestor(repositoryOf(name), target, prior))) continue;
    if (!isAncestor(repositoryOf(name), prior, target)) throw new Error(`Package pin is not an owner advance: ${name}`);
    changes.push({ ...row, next: prefix + target, prior, target });
  }
  return changes;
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
