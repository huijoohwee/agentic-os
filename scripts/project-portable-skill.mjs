import { runPortableSkillProjection } from '../lib/portable-skill.mjs';

try { runPortableSkillProjection(); } catch (error) {
  process.stderr.write('portable skill projection: ' + error.message + '\n');
  process.exitCode = 1;
}
