import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { verifyGeneratedCss } from '../lib/design-token-overrides.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
test('generated CSS binds its output and tracked inputs to the registered profile', () => {
  const profile = Buffer.from(':root{--agentic-panel-gap:12px}');
  const source = Buffer.from('export const value = 1');
  const css = Buffer.concat([profile, Buffer.from('.content{color:inherit}')]);
  const input = (path, bytes) => ({ path, bytes: bytes.length, sha256: digest(bytes) });
  const manifest = { schema: 'test/v1', inputs: [input('profile.css', profile), input('source.js', source)],
    outputs: [input('view.css', css)] };
  const rule = { schema: 'test/v1', manifest: 'manifest.json', output: 'view.css', profile: 'profile.css' };
  const files = { 'profile.css': profile, 'source.js': source, 'manifest.json': Buffer.from(JSON.stringify(manifest)) };
  const read = path => files[path];
  assert.equal(verifyGeneratedCss(rule, css, read), true);
  assert.equal(verifyGeneratedCss(rule, Buffer.concat([css, Buffer.from('changed')]), read), false);
  files['source.js'] = Buffer.from('changed');
  assert.equal(verifyGeneratedCss(rule, css, read), false);
  files['source.js'] = source;
  files['profile.css'] = Buffer.from('changed');
  assert.equal(verifyGeneratedCss(rule, css, read), false);
});
