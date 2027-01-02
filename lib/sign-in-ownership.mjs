import { spawnSync } from 'node:child_process';

// Google and GitHub sign-in belongs to agentic-gateway/connectors/identity-sign-in.
// Byte comparison cannot see a rewritten copy, so this looks for what every copy needs: the provider's own addresses.
const SIGN_IN_ADDRESSES = [
  'accounts\\.google\\.com/(o/oauth2|gsi)', 'apis\\.google\\.com/js/(api|platform)', 'www\\.googleapis\\.com/oauth2/v[0-9]+/certs',
  'github\\.com/login/oauth', '@react-oauth/google',
].join('|');
const OWNER = 'agentic-gateway';
const DEFINITION = 'agentic-os/lib/sign-in-ownership.mjs';
// Documentation may describe an address, and a test may stand in for the provider.
const DESCRIPTIVE = /\.(?:md|txt)$|(?:^|\/)(?:package-lock\.json|__tests__|__pbt__|tests?|fixtures?)(?:\/|$)|\.(?:test|spec)\./u;

export function signInAddresses(root, revision) {
  const result = spawnSync('git', ['--no-replace-objects', 'grep', '-IcE', '-z', SIGN_IN_ADDRESSES, revision, '--'],
    { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 60000 });
  if (result.error || ![0, 1].includes(result.status)) throw result.error ?? Error(result.stderr);
  return new Map([...result.stdout.matchAll(/([^\0]+)\0(\d+)\n/gu)]
    .map(([, name, count]) => [name.slice(revision.length + 1), Number(count)]).filter(([path]) => !DESCRIPTIVE.test(path)));
}
/** Uses already on the protected base may stay until they migrate. New or additional ones fail. */
export function checkSignInOwnership({ root, repo, base, revision }) {
  if (repo === OWNER) return [];
  const before = base === revision ? null : signInAddresses(root, base);
  return [...signInAddresses(root, revision)]
    .filter(([path, count]) => `${repo}/${path}` !== DEFINITION && before && count > (before.get(path) ?? 0))
    .map(([path]) => `${path}: use agentic-gateway/connectors/identity-sign-in instead of a separate Google or GitHub sign-in`);
}
