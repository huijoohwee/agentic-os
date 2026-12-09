/** Read-only start preflight: every refusal detectable without loading an untrusted profile. */
import { assertStartCheckout, loadRepositoryTrust, REPOSITORY_PROFILE_FILENAME } from './git-repository.mjs';
import { remoteTransport } from './git.mjs';
import { bindProfileToRemote } from './github-provider.mjs';
import { remoteRepositoryIdentity, repositoryIdentity } from './github-rest.mjs';

const FIX = {
  'blocked-repository-trust-invalid': 'remove the invalid anchor under .git/agentic-os, then run setup',
  'blocked-repository-trust-conflict': 'run profile init, review and commit the profile, then run setup',
  'blocked-provider-repository-identity': 'git remote set-url origin <the repository the profile names>',
};

/** Returns refusal lines; callers act only on two or more, so one refusal keeps its original text. */
export function startProblems(root, trusted) {
  const found = [], add = (error, fix = FIX[error.reason]) =>
    found.push(`${error.reason ?? 'blocked-start'}: ${error.message}${fix ? ` (fix: ${fix})` : ''}`);
  let profile = null, anchor = null;
  try { anchor = loadRepositoryTrust(root, { required: false }); } catch { /* reported by trusted() */ }
  try {
    ({ profile } = trusted(root));
    if (!profile) add({ reason: 'blocked-repository-profile-missing',
      message: `run agentic-os profile init, review and commit ${REPOSITORY_PROFILE_FILENAME} before setup` });
  } catch (error) { add(error); }
  let origin = null;
  try { origin = remoteRepositoryIdentity(remoteTransport('origin', root).fetchUrl); } catch { /* no origin */ }
  // Without a verified profile the expected name comes from the trust anchor, else from origin; it is a hint, not authority.
  const subject = profile ?? anchor ?? (origin && { repository: origin.repository });
  if (!repositoryIdentity(subject?.repository)) return found;
  try { assertStartCheckout(root, subject); } catch (error) { add(error, 'rename or re-clone the checkout to the expected name'); }
  if (profile ? profile.adapters.provider?.id === 'github' : anchor) try { bindProfileToRemote(subject, root); } catch (error) { add(error); }
  return found;
}
