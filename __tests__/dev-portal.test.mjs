import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createDevPortal, devRepositories } from '../lib/dev-portal.mjs';

const script = `const s = require('node:http').createServer((q, r) => r.end('ok'));
if (process.env.PORT) process.exit(2);
s.listen(0, '127.0.0.1', () => console.log('Local: \\x1b[36mhttp://127.0.0.1:' + s.address().port + '/\\x1b[0m'));`;

test('lists only checked-out catalog repositories that define a dev script', t => {
  const root = mkdtempSync(join(tmpdir(), 'portal-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [name, scripts] of [['a', { dev: 'x' }], ['b', {}], ['c', { dev: 'x' }]]) {
    mkdirSync(join(root, name));
    writeFileSync(join(root, name, 'package.json'), JSON.stringify({ scripts }));
  }
  const catalog = { repositories: [{ directory: 'a' }, { directory: 'b' }, { directory: 'missing' }] };
  assert.deepEqual(devRepositories(root, catalog), [{ name: 'a', cwd: realpathSync(join(root, 'a')) }]);
});

test('starts and stops only known repositories, and only for its own page', async t => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), 'portal-')));
  const portal = createDevPortal({ repositories: [{ name: 'app', cwd }], listening: async () => [],
    command: [process.execPath, ['-e', script]] });
  process.env.PORT = '4170';
  await new Promise(resolve => portal.server.listen(0, '127.0.0.1', resolve));
  t.after(() => { delete process.env.PORT; portal.close(); rmSync(cwd, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${portal.server.address().port}`;
  const token = /const token = '([a-f0-9]+)'/u.exec(await (await fetch(base)).text())[1];
  const post = (path, headers = { 'x-portal-token': token }) => fetch(base + path, { method: 'POST', headers });
  const app = async () => (await (await fetch(`${base}/state`)).json())[0];
  const until = async status => {
    for (let attempt = 0; attempt < 100; attempt++, await delay(50)) {
      const now = await app();
      if (now.status === status) return now;
    }
    assert.fail(`app never became ${status}`);
  };

  assert.equal((await post('/start/app', {})).status, 403);
  assert.equal((await post('/start/other')).status, 404);
  const foreign = await new Promise(resolve => request(`${base}/state`, { headers: { host: 'example.test:80' } },
    response => resolve(response.statusCode)).end());
  assert.equal(foreign, 403);
  assert.equal((await app()).status, 'stopped');

  assert.equal((await post('/start/app')).status, 202);
  const { urls: [url] } = await until('running');
  assert.equal(await (await fetch(url)).text(), 'ok');
  assert.equal((await post('/stop/app')).status, 202);
  await until('stopped');
  await assert.rejects(fetch(url));
});

test('shows a server started elsewhere without offering to stop it', async t => {
  const portal = createDevPortal({ repositories: [{ name: 'app', cwd: '/w/app' }],
    probe: async port => port === 5173 ? 'http://127.0.0.1:5173/' : null,
    listening: async () => [{ pid: 1, cwd: '/w/app/canvas', port: 5173 }, { pid: 1, cwd: '/w/app', port: 9229 }, { pid: 2, cwd: '/w/app-two', port: 9 }] });
  await new Promise(resolve => portal.server.listen(0, '127.0.0.1', resolve));
  t.after(() => portal.close());
  const [app] = await (await fetch(`http://127.0.0.1:${portal.server.address().port}/state`)).json();
  assert.equal(app.status, 'outside');
  assert.deepEqual(app.urls, ['http://127.0.0.1:5173/']);
});
