import { verifySkillsRefresh } from './dev-release.mjs';

const oid = value => typeof value === 'string' && /^[0-9a-f]{40}$/u.test(value);
const branchPath = 'repos/huijoohwee/agentic-skills/branches/main';

export async function verifySharedSkillsCloseout({ closeoutPrd, cwd }, { read, ...wait } = {}) {
  if (!['updated', 'no-change'].includes(closeoutPrd?.disposition)) throw Error('END has no valid shared-skill disposition');
  if (closeoutPrd.disposition === 'no-change') return {
    schema: 'agentic-os/shared-skills-closeout/v1',
    disposition: { kind: closeoutPrd.disposition, detail: closeoutPrd.detail },
    skillsRefresh: { status: 'not-required', reason: 'no reusable skill changed' },
  };
  const skillsRefresh = await verifySkillsRefresh(read, cwd, wait), revision = skillsRefresh.revision;
  let sharedSkill;
  const path = closeoutPrd.skillPath;
  if (!oid(revision) || !/^skills\/[a-z0-9-]+\/SKILL\.md$/iu.test(path ?? '')) throw Error('Updated shared-skill disposition is not bound to a portable Skills file');
  const file = read('repos/huijoohwee/agentic-skills/contents/' + path + '?ref=' + revision, cwd);
  if (file?.path !== path || !oid(file?.sha)) throw Error('Updated portable skill is absent from protected agentic-skills@' + revision);
  sharedSkill = { path, sourceRevision: revision, blob: file.sha };
  if (read(branchPath, cwd)?.commit?.sha !== revision) throw Error('Protected agentic-skills/main changed during closeout verification; retry END');
  return { schema: 'agentic-os/shared-skills-closeout/v1', disposition: { kind: closeoutPrd.disposition, detail: closeoutPrd.detail }, skillsRefresh, ...(sharedSkill ? { sharedSkill } : {}) };
}
