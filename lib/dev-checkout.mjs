import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { dirname } from 'node:path';

const git = (cwd, ...args) => execFileSync('git', args, {
  cwd, encoding: 'utf8', timeout: 15000, maxBuffer: 499000, stdio: ['ignore', 'pipe', 'pipe'],
}).trim();

export function observeDevCheckout(root) {
  const path = realpathSync(root);
  const top = realpathSync(git(path, 'rev-parse', '--show-toplevel'));
  const revision = git(path, 'rev-parse', 'HEAD');
  if (!/^[a-f0-9]{40}$/u.test(revision)) throw Error('Dev requires an exact Git revision');
  const dirty = Boolean(git(path, 'status', '--porcelain', '--untracked-files=no'));
  return { path, top, revision, dirty };
}

// Bind the app entry to the checkout that launched it, including managed review starts.
export function assertDevCheckout(root, { cwd = process.cwd(), env = process.env } = {}) {
  const checkout = observeDevCheckout(root);
  const expectedRoot = env.AGENTIC_OS_DEV_ROOT;
  const expectedRevision = env.AGENTIC_OS_DEV_REVISION;
  if (checkout.path !== checkout.top || realpathSync(cwd) !== checkout.path ||
      (env.npm_package_json && realpathSync(dirname(env.npm_package_json)) !== checkout.path) ||
      Boolean(expectedRoot) !== Boolean(expectedRevision) ||
      (expectedRoot && (realpathSync(expectedRoot) !== checkout.path ||
        expectedRevision !== checkout.revision || checkout.dirty)))
    throw Error('Dev checkout differs from the launching or reviewed checkout');
  return checkout;
}
